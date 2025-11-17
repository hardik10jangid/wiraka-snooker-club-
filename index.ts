import express, { type Request, Response, NextFunction } from "express";
import session from "express-session";
import connectPgSimple from "connect-pg-simple";
import { registerRoutes } from "./routes";
import { setupVite, serveStatic, log } from "./vite";
import { pool } from "./storage";

const app = express();

// Global safety nets - perform graceful shutdown on unexpected errors
// After uncaught exceptions, Node is in undefined state and must restart
let isShuttingDown = false;

async function gracefulShutdown(exitCode: number = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  
  console.log('Initiating graceful shutdown...');
  
  try {
    // Close database connections
    await pool.end();
    console.log('Database connections closed');
    
    // Exit process - supervisor will restart it
    process.exit(exitCode);
  } catch (error) {
    console.error('Error during shutdown:', error);
    process.exit(1);
  }
}

process.on('uncaughtException', async (error) => {
  console.error('FATAL: Uncaught exception - initiating graceful shutdown');
  console.error(error);
  await gracefulShutdown(1);
});

process.on('unhandledRejection', async (reason, promise) => {
  console.error('FATAL: Unhandled promise rejection - initiating graceful shutdown');
  console.error('Promise:', promise);
  console.error('Reason:', reason);
  await gracefulShutdown(1);
});

// Graceful shutdown on SIGTERM
process.on('SIGTERM', async () => {
  console.log('SIGTERM received');
  await gracefulShutdown(0);
});

// Session types
declare module 'express-session' {
  interface SessionData {
    userId: string;
    username: string;
    role: string;
    name: string;
  }
}

declare module 'http' {
  interface IncomingMessage {
    rawBody: unknown
  }
}

app.use(express.json({
  verify: (req, _res, buf) => {
    req.rawBody = buf;
  }
}));
app.use(express.urlencoded({ extended: false }));

// Validate critical environment variables on startup
const sessionSecret = process.env.SESSION_SECRET;
if (!sessionSecret || sessionSecret === 'wiraka-snooker-secret-change-in-production') {
  console.warn('⚠️  WARNING: Using default session secret! Set SESSION_SECRET environment variable for production.');
  console.warn('⚠️  Security risk: Sessions may be vulnerable to hijacking.');
}

if (!process.env.DATABASE_URL) {
  console.error('❌ CRITICAL: DATABASE_URL environment variable is not set!');
  process.exit(1);
}

// Session middleware
const PgSession = connectPgSimple(session);
app.use(session({
  store: new PgSession({
    pool: pool,
    createTableIfMissing: true,
  }),
  secret: sessionSecret || 'wiraka-snooker-secret-change-in-production',
  resave: false,
  saveUninitialized: false,
  cookie: {
    secure: process.env.NODE_ENV === 'production',
    httpOnly: true,
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30 days
  }
}));

app.use((req, res, next) => {
  const start = Date.now();
  const path = req.path;
  let capturedJsonResponse: Record<string, any> | undefined = undefined;

  const originalResJson = res.json;
  res.json = function (bodyJson, ...args) {
    capturedJsonResponse = bodyJson;
    return originalResJson.apply(res, [bodyJson, ...args]);
  };

  res.on("finish", () => {
    const duration = Date.now() - start;
    if (path.startsWith("/api")) {
      let logLine = `${req.method} ${path} ${res.statusCode} in ${duration}ms`;
      if (capturedJsonResponse) {
        logLine += ` :: ${JSON.stringify(capturedJsonResponse)}`;
      }

      if (logLine.length > 80) {
        logLine = logLine.slice(0, 79) + "…";
      }

      log(logLine);
    }
  });

  next();
});

(async () => {
  const server = await registerRoutes(app);

  app.use((err: any, req: Request, res: Response, _next: NextFunction) => {
    const status = err.status || err.statusCode || 500;
    const message = err.message || "Internal Server Error";

    // Log error details for debugging (without crashing the process)
    console.error(`[ERROR] ${req.method} ${req.path} - Status: ${status}`);
    console.error('Error details:', err);
    
    res.status(status).json({ message });
    // DO NOT throw err here - it crashes the entire process!
  });

  // importantly only setup vite in development and after
  // setting up all the other routes so the catch-all route
  // doesn't interfere with the other routes
  if (app.get("env") === "development") {
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  // ALWAYS serve the app on the port specified in the environment variable PORT
  // Other ports are firewalled. Default to 5000 if not specified.
  // this serves both the API and the client.
  // It is the only port that is not firewalled.
  const port = parseInt(process.env.PORT || '5000', 10);
  server.listen({
    port,
    host: "0.0.0.0",
    reusePort: true,
  }, () => {
    log(`serving on port ${port}`);
  });
})();
