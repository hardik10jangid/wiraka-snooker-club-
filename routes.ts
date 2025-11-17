import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { 
  insertCustomerSchema, 
  insertSessionSchema, 
  insertTransactionSchema,
  insertRefreshmentItemSchema, 
  insertCustomerRefreshmentSchema,
  insertExpenditureSchema,
  insertUserSchema,
  updateProfileSchema,
  changePasswordSchema,
  resetPasswordSchema
} from "@shared/schema";
import bcrypt from "bcryptjs";
import { parseBusinessDate } from "./time-utils";

// Date validation helper
function validateDateParam(dateStr: string): boolean {
  return parseBusinessDate(dateStr) !== null;
}

// Authentication middleware
function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Unauthorized" });
  }
  next();
}

function requireAdmin(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId || req.session.role !== 'admin') {
    return res.status(403).json({ error: "Forbidden - Admin access required" });
  }
  next();
}

export async function registerRoutes(app: Express): Promise<Server> {
  // Initialize defaults (refreshment items and default admin user)
  await storage.initializeDefaults();
  
  // Health check endpoint (no auth required)
  app.get("/api/health", async (req, res) => {
    try {
      // Check database connectivity
      await storage.getAllCustomers();
      res.json({ 
        status: "healthy", 
        database: "connected",
        timestamp: new Date().toISOString()
      });
    } catch (error: any) {
      console.error('Health check failed:', error);
      res.status(503).json({ 
        status: "unhealthy", 
        database: "disconnected",
        error: error.message,
        timestamp: new Date().toISOString()
      });
    }
  });
  
  // Authentication routes (no auth required)
  app.post("/api/auth/login", async (req, res) => {
    try {
      const { username, password } = req.body;
      
      if (!username || !password) {
        return res.status(400).json({ error: "Username and password are required" });
      }
      
      const user = await storage.getUserByUsername(username);
      if (!user) {
        return res.status(401).json({ error: "Invalid username or password" });
      }
      
      const validPassword = await bcrypt.compare(password, user.passwordHash);
      if (!validPassword) {
        return res.status(401).json({ error: "Invalid username or password" });
      }
      
      // Set session
      req.session.userId = user.id;
      req.session.username = user.username;
      req.session.role = user.role;
      req.session.name = user.name;
      
      res.json({
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy((err) => {
      if (err) {
        return res.status(500).json({ error: "Failed to logout" });
      }
      res.json({ success: true });
    });
  });

  app.get("/api/auth/me", (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    
    res.json({
      id: req.session.userId,
      username: req.session.username,
      name: req.session.name,
      role: req.session.role,
    });
  });

  // User management routes (admin only)
  app.get("/api/users", requireAdmin, async (req, res) => {
    try {
      const users = await storage.getAllUsers();
      // Don't send password hashes
      const safeUsers = users.map(u => ({
        id: u.id,
        username: u.username,
        name: u.name,
        role: u.role,
        createdAt: u.createdAt,
      }));
      res.json(safeUsers);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/users", requireAdmin, async (req, res) => {
    try {
      const data = insertUserSchema.parse(req.body);
      
      // Check if username already exists
      const existing = await storage.getUserByUsername(data.username);
      if (existing) {
        return res.status(400).json({ error: "Username already exists" });
      }
      
      const user = await storage.createUser(data);
      res.json({
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        createdAt: user.createdAt,
      });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.delete("/api/users/:id", requireAdmin, async (req, res) => {
    try {
      // Prevent deleting yourself
      if (req.params.id === req.session.userId) {
        return res.status(400).json({ error: "Cannot delete your own account" });
      }
      
      await storage.deleteUser(req.params.id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // All routes below require authentication
  app.use("/api/*", requireAuth);

  // Profile and password management routes
  app.patch("/api/users/me/profile", async (req, res) => {
    try {
      const data = updateProfileSchema.parse(req.body);
      
      const updatedUser = await storage.updateUserProfile(req.session.userId!, data.name.trim());
      
      // Update session with new name
      req.session.name = updatedUser.name;
      
      // Return sanitized user data (no passwordHash)
      res.json({
        id: updatedUser.id,
        username: updatedUser.username,
        name: updatedUser.name,
        role: updatedUser.role,
      });
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: error.errors[0].message });
      }
      res.status(500).json({ error: error.message });
    }
  });

  app.patch("/api/users/me/password", async (req, res) => {
    try {
      const data = changePasswordSchema.parse(req.body);
      
      // Verify current password
      const user = await storage.getUser(req.session.userId!);
      if (!user) {
        return res.status(404).json({ error: "User not found" });
      }
      
      const validPassword = await bcrypt.compare(data.currentPassword, user.passwordHash);
      if (!validPassword) {
        return res.status(401).json({ error: "Current password is incorrect" });
      }
      
      // Update password (hashing is done in storage layer)
      await storage.updateUserPassword(req.session.userId!, data.newPassword);
      
      // Save session data before regeneration
      const sessionData = {
        userId: req.session.userId,
        username: req.session.username,
        name: req.session.name,
        role: req.session.role,
      };
      
      // Regenerate session to prevent fixation attacks
      req.session.regenerate((err) => {
        if (err) {
          console.error('Session regeneration error:', err);
          return res.status(500).json({ error: "Failed to update session" });
        }
        
        // CRITICAL: Restore session data on the NEW session object
        req.session.userId = sessionData.userId;
        req.session.username = sessionData.username;
        req.session.name = sessionData.name;
        req.session.role = sessionData.role;
        
        // Save the session before responding
        req.session.save((saveErr) => {
          if (saveErr) {
            console.error('Session save error:', saveErr);
            return res.status(500).json({ error: "Failed to save session" });
          }
          res.json({ success: true, message: "Password updated successfully" });
        });
      });
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: error.errors[0].message });
      }
      res.status(500).json({ error: error.message });
    }
  });

  // Admin-only: Reset user password
  app.patch("/api/users/:id/password", requireAdmin, async (req, res) => {
    try {
      const data = resetPasswordSchema.parse(req.body);
      
      // Update password (hashing is done in storage layer)
      await storage.updateUserPassword(req.params.id, data.newPassword);
      
      res.json({ success: true, message: "Password reset successfully" });
    } catch (error: any) {
      if (error.name === 'ZodError') {
        return res.status(400).json({ error: error.errors[0].message });
      }
      res.status(500).json({ error: error.message });
    }
  });
  
  // Customer routes
  app.get("/api/customers", async (req, res) => {
    try {
      const query = req.query.search as string;
      const customers = query 
        ? await storage.searchCustomers(query)
        : await storage.getAllCustomers();
      res.json(customers);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/customers/:id", async (req, res) => {
    try {
      const customer = await storage.getCustomer(req.params.id);
      if (!customer) {
        return res.status(404).json({ error: "Customer not found" });
      }
      res.json(customer);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/customers/:id/metrics", async (req, res) => {
    try {
      const date = req.query.date as string | undefined;
      if (date && !validateDateParam(date)) {
        return res.status(400).json({ error: "Invalid date. Use YYYY-MM-DD format with a valid date" });
      }
      const metrics = await storage.getCustomerMetrics(req.params.id, date);
      res.json(metrics);
    } catch (error: any) {
      if (error.message === "Invalid date provided") {
        return res.status(400).json({ error: error.message });
      }
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/customers", async (req, res) => {
    try {
      const data = insertCustomerSchema.parse(req.body);
      
      // Check if customer with phone already exists
      const existing = await storage.getCustomerByPhone(data.phone);
      if (existing) {
        return res.status(400).json({ error: "Customer with this phone number already exists" });
      }
      
      const customer = await storage.createCustomer(data);
      res.json(customer);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.patch("/api/customers/:id/due", async (req, res) => {
    try {
      const { amount } = req.body;
      if (typeof amount !== "number") {
        return res.status(400).json({ error: "Amount must be a number" });
      }
      const customer = await storage.updateCustomerDue(req.params.id, amount);
      res.json(customer);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.delete("/api/customers/:id", async (req, res) => {
    try {
      await storage.deleteCustomer(req.params.id);
      res.json({ success: true });
    } catch (error: any) {
      if (error.message === "Customer not found") {
        return res.status(404).json({ error: error.message });
      }
      if (error.message.includes("Cannot delete")) {
        return res.status(400).json({ error: error.message });
      }
      res.status(500).json({ error: error.message });
    }
  });

  // Session routes
  app.post("/api/sessions", async (req, res) => {
    try {
      const data = insertSessionSchema.parse(req.body);
      const session = await storage.createSession(data);
      res.json(session);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.get("/api/sessions/active", async (req, res) => {
    try {
      const sessions = await storage.getActiveSessions();
      res.json(sessions);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/sessions/today", async (req, res) => {
    try {
      const sessions = await storage.getTodaySessions();
      res.json(sessions);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/sessions/:id", async (req, res) => {
    try {
      const session = await storage.getSession(req.params.id);
      if (!session) {
        return res.status(404).json({ error: "Session not found" });
      }
      res.json(session);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.patch("/api/sessions/:id/customer", async (req, res) => {
    try {
      const { customerId } = req.body;
      
      if (!customerId) {
        return res.status(400).json({ error: "customerId is required" });
      }
      
      // Verify customer exists
      const customer = await storage.getCustomer(customerId);
      if (!customer) {
        return res.status(404).json({ error: "Customer not found" });
      }
      
      // Verify session exists
      const session = await storage.getSession(req.params.id);
      if (!session) {
        return res.status(404).json({ error: "Session not found" });
      }
      
      const updatedSession = await storage.updateSessionCustomer(req.params.id, customerId);
      res.json(updatedSession);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.patch("/api/sessions/:id/complete", async (req, res) => {
    try {
      const session = await storage.getSession(req.params.id);
      if (!session) {
        return res.status(404).json({ error: "Session not found" });
      }
      
      const { endTime, tableCharges, totalAmount, participantIds = [], markAsPaid = false } = req.body;
      
      // Validate: must have either legacy customerId or new participantIds
      if (!session.customerId && (!participantIds || participantIds.length === 0)) {
        return res.status(400).json({ error: "Cannot complete session without assigning customer(s)" });
      }
      
      // For doubles/multi-player: validate participantIds (1-2 for snooker/pool)
      if (participantIds.length > 0 && session.gameType !== 'rummy' && participantIds.length > 2) {
        return res.status(400).json({ error: "Snooker/Pool sessions support maximum 2 players" });
      }
      
      // Verify all participant customers exist and no duplicates
      if (participantIds.length > 0) {
        // Check for duplicate participants
        const uniqueIds = new Set(participantIds);
        if (uniqueIds.size !== participantIds.length) {
          return res.status(400).json({ error: "Cannot assign the same customer multiple times" });
        }
        
        for (const customerId of participantIds) {
          const customer = await storage.getCustomer(customerId);
          if (!customer) {
            return res.status(404).json({ error: `Customer not found: ${customerId}` });
          }
        }
      }
      
      const completedSession = await storage.completeSession(
        req.params.id,
        new Date(endTime),
        tableCharges,
        totalAmount,
        participantIds,
        markAsPaid
      );
      res.json(completedSession);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.patch("/api/sessions/:id/pay", async (req, res) => {
    try {
      const session = await storage.getSession(req.params.id);
      if (!session) {
        return res.status(404).json({ error: "Session not found" });
      }
      
      if (!session.customerId) {
        return res.status(400).json({ error: "Cannot mark session as paid without assigning a customer" });
      }
      
      if (!session.endTime) {
        return res.status(400).json({ error: "Cannot mark session as paid before completion" });
      }
      
      const paidSession = await storage.markSessionPaid(req.params.id);
      res.json(paidSession);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/sessions/customer/:customerId", async (req, res) => {
    try {
      const date = req.query.date as string | undefined;
      if (date && !validateDateParam(date)) {
        return res.status(400).json({ error: "Invalid date. Use YYYY-MM-DD format with a valid date" });
      }
      const sessions = date
        ? await storage.getSessionsByCustomerAndDate(req.params.customerId, date)
        : await storage.getSessionsByCustomer(req.params.customerId);
      res.json(sessions);
    } catch (error: any) {
      if (error.message === "Invalid date provided") {
        return res.status(400).json({ error: error.message });
      }
      res.status(500).json({ error: error.message });
    }
  });

  // Rummy session routes
  app.post("/api/rummy/sessions", async (req, res) => {
    try {
      const { tableId, customerIds } = req.body;
      
      if (!tableId || !Array.isArray(customerIds)) {
        return res.status(400).json({ error: "tableId and customerIds array are required" });
      }
      
      if (customerIds.length < 3 || customerIds.length > 12) {
        return res.status(400).json({ error: "Rummy requires 3-12 players" });
      }
      
      const result = await storage.createRummySession(tableId, customerIds);
      res.json(result);
    } catch (error: any) {
      // Handle unique constraint violation from database-level protection
      if (error.message?.includes("unique_active_rummy_table") || error.message === "Table is already in use") {
        return res.status(409).json({ error: "Table is already in use" });
      }
      res.status(400).json({ error: error.message });
    }
  });

  app.post("/api/rummy/sessions/:id/complete", async (req, res) => {
    try {
      const session = await storage.completeRummySession(req.params.id);
      res.json(session);
    } catch (error: any) {
      if (error.message === "Session not found") {
        return res.status(404).json({ error: error.message });
      }
      res.status(400).json({ error: error.message });
    }
  });

  app.get("/api/sessions/:id/participants", async (req, res) => {
    try {
      const participants = await storage.getSessionParticipants(req.params.id);
      res.json(participants);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Refreshment item routes
  app.get("/api/refreshments", async (req, res) => {
    try {
      const items = await storage.getAllRefreshmentItems();
      res.json(items);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/refreshments/:id", async (req, res) => {
    try {
      const item = await storage.getRefreshmentItem(req.params.id);
      if (!item) {
        return res.status(404).json({ error: "Item not found" });
      }
      res.json(item);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/refreshments", async (req, res) => {
    try {
      const data = insertRefreshmentItemSchema.parse(req.body);
      const item = await storage.createRefreshmentItem(data);
      res.json(item);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.patch("/api/refreshments/:id/stock", async (req, res) => {
    try {
      const { stock } = req.body;
      if (typeof stock !== "number") {
        return res.status(400).json({ error: "Stock must be a number" });
      }
      const item = await storage.updateRefreshmentStock(req.params.id, stock);
      res.json(item);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.patch("/api/refreshments/:id", async (req, res) => {
    try {
      const updates = req.body;
      const item = await storage.updateRefreshmentItem(req.params.id, updates);
      res.json(item);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.delete("/api/refreshments/:id", async (req, res) => {
    try {
      await storage.deleteRefreshmentItem(req.params.id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Customer refreshment routes
  app.post("/api/customers/:customerId/refreshments", async (req, res) => {
    try {
      const { itemId, quantity, price, paid } = req.body;
      const data = insertCustomerRefreshmentSchema.parse({
        customerId: req.params.customerId,
        itemId,
        quantity,
        price,
        paid: paid || false,
      });
      const customerRefreshment = await storage.addRefreshmentToCustomer(data);
      
      // If paid, create a transaction record for daily sales tracking
      if (paid) {
        const amount = parseFloat(price) * quantity;
        await storage.createTransaction({
          customerId: req.params.customerId,
          type: 'refreshment_payment',
          amount: amount.toFixed(2),
          description: `Refreshment payment`,
        });
      }
      
      res.json(customerRefreshment);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.get("/api/customers/:customerId/refreshments", async (req, res) => {
    try {
      const date = req.query.date as string | undefined;
      if (date && !validateDateParam(date)) {
        return res.status(400).json({ error: "Invalid date. Use YYYY-MM-DD format with a valid date" });
      }
      const refreshments = date 
        ? await storage.getCustomerRefreshmentsByDate(req.params.customerId, date)
        : await storage.getCustomerRefreshments(req.params.customerId);
      res.json(refreshments);
    } catch (error: any) {
      if (error.message === "Invalid date provided") {
        return res.status(400).json({ error: error.message });
      }
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/customers/:customerId/refreshments/unpaid", async (req, res) => {
    try {
      const refreshments = await storage.getUnpaidCustomerRefreshments(req.params.customerId);
      res.json(refreshments);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.post("/api/customers/:customerId/refreshments/pay", async (req, res) => {
    try {
      await storage.markCustomerRefreshmentsPaid(req.params.customerId);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Transaction routes
  app.post("/api/transactions", async (req, res) => {
    try {
      const data = insertTransactionSchema.parse(req.body);
      const transaction = await storage.createTransaction(data);
      // Fetch updated customer to return with response
      const customer = await storage.getCustomer(data.customerId);
      res.json({ transaction, customer });
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.get("/api/customers/:customerId/transactions", async (req, res) => {
    try {
      const date = req.query.date as string | undefined;
      if (date && !validateDateParam(date)) {
        return res.status(400).json({ error: "Invalid date. Use YYYY-MM-DD format with a valid date" });
      }
      const transactions = date
        ? await storage.getCustomerTransactionsByDate(req.params.customerId, date)
        : await storage.getCustomerTransactions(req.params.customerId);
      res.json(transactions);
    } catch (error: any) {
      if (error.message === "Invalid date provided") {
        return res.status(400).json({ error: error.message });
      }
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/transactions/today", async (req, res) => {
    try {
      const transactions = await storage.getTodayTransactions();
      res.json(transactions);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Expenditure routes
  app.post("/api/expenditures", async (req, res) => {
    try {
      const data = insertExpenditureSchema.parse(req.body);
      const expenditure = await storage.createExpenditure(data);
      res.json(expenditure);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.get("/api/expenditures/today", async (req, res) => {
    try {
      const expenditures = await storage.getTodayExpenditures();
      res.json(expenditures);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.get("/api/expenditures", async (req, res) => {
    try {
      const { date } = req.query;
      
      if (date) {
        // Validate date format
        const dateStr = date as string;
        const parsedDate = new Date(dateStr);
        
        if (isNaN(parsedDate.getTime())) {
          return res.status(400).json({ error: "Invalid date format. Use YYYY-MM-DD" });
        }
        
        const expenditures = await storage.getExpendituresByDate(parsedDate);
        res.json(expenditures);
      } else {
        const expenditures = await storage.getAllExpenditures();
        res.json(expenditures);
      }
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.patch("/api/expenditures/:id", async (req, res) => {
    try {
      const updates = req.body;
      const expenditure = await storage.updateExpenditure(req.params.id, updates);
      res.json(expenditure);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  app.delete("/api/expenditures/:id", async (req, res) => {
    try {
      await storage.deleteExpenditure(req.params.id);
      res.json({ success: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Customer due manual adjustment route
  app.patch("/api/customers/:id/due/set", async (req, res) => {
    try {
      const { amount } = req.body;
      if (typeof amount !== "number") {
        return res.status(400).json({ error: "Amount must be a number" });
      }
      const customer = await storage.setCustomerDue(req.params.id, amount);
      res.json(customer);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Attendance routes
  app.post("/api/attendance", async (req, res) => {
    try {
      const { customerId } = req.body;
      const attendance = await storage.markAttendance({
        customerId,
        date: new Date(),
      });
      res.json(attendance);
    } catch (error: any) {
      res.status(400).json({ error: error.message });
    }
  });

  app.get("/api/attendance/today", async (req, res) => {
    try {
      const attendance = await storage.getTodayAttendance();
      res.json(attendance);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Dashboard stats route
  app.get("/api/stats/dashboard", async (req, res) => {
    try {
      const activeSessions = await storage.getActiveSessions();
      const todaySessions = await storage.getTodaySessions();
      const customers = await storage.getAllCustomers();
      
      // Today's Revenue: Sessions played today that are paid
      const todayRevenue = todaySessions
        .filter(s => s.paid)
        .reduce((sum, s) => sum + parseFloat(s.totalAmount || "0"), 0);
      
      // Today's Collections: All payments received today
      // 1. Sessions marked as paid today (by paidAt, regardless of when played)
      const sessionsPaidToday = await storage.getPaidSessionsByDate(new Date());
      const collectionsFromSessions = sessionsPaidToday
        .reduce((sum, s) => sum + parseFloat(s.totalAmount || "0"), 0);
      
      // 2. Deposits and payments received today
      const todayTransactions = await storage.getTodayTransactions();
      const collectionsFromTransactions = todayTransactions
        .filter(t => t.type === 'deposit' || t.type === 'payment' || t.type === 'refreshment_payment')
        .reduce((sum, t) => sum + Math.abs(parseFloat(t.amount)), 0);
      
      const todayCollections = collectionsFromSessions + collectionsFromTransactions;
      
      const pendingDues = customers
        .reduce((sum, c) => sum + parseFloat(c.dueAmount || "0"), 0);
      
      const lowStockItems = (await storage.getAllRefreshmentItems())
        .filter(item => item.stock < 10).length;
      
      res.json({
        activeTables: activeSessions.length,
        todayRevenue: todayRevenue.toFixed(2),
        todayCollections: todayCollections.toFixed(2),
        totalCustomers: customers.length,
        pendingDues: pendingDues.toFixed(2),
        lowStockItems,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Daily sales report route
  app.get("/api/reports/daily-sales", async (req, res) => {
    try {
      // Get date from query parameter or default to today
      const dateParam = req.query.date as string;
      const targetDate = dateParam ? new Date(dateParam) : new Date();
      
      // Get paid sessions by payment date (not start date)
      const paidSessions = await storage.getPaidSessionsByDate(targetDate);
      
      // Calculate table revenue from paid sessions
      const totalTableRevenue = paidSessions
        .reduce((sum, s) => sum + parseFloat(s.tableCharges || "0"), 0);
      
      // Get transactions for the specific date
      const dateTransactions = await storage.getTransactionsByDate(targetDate);
      const paidRefreshmentTransactions = dateTransactions.filter(
        t => t.type === 'refreshment_payment'
      );
      const totalRefreshmentRevenue = paidRefreshmentTransactions
        .reduce((sum, t) => sum + parseFloat(t.amount), 0);
      
      const grandTotal = totalTableRevenue + totalRefreshmentRevenue;
      
      // Get customer details for each session
      const sessionDetails = await Promise.all(
        paidSessions.map(async (session) => {
          const customer = session.customerId 
            ? await storage.getCustomer(session.customerId)
            : null;
          return {
            sessionId: session.id,
            customerName: customer?.name || "Unknown",
            tableCharges: parseFloat(session.tableCharges || "0"),
            refreshmentCharges: 0,
            totalAmount: parseFloat(session.tableCharges || "0"),
            paidAt: session.paidAt,
          };
        })
      );
      
      res.json({
        totalTableRevenue: totalTableRevenue.toFixed(2),
        totalRefreshmentRevenue: totalRefreshmentRevenue.toFixed(2),
        grandTotal: grandTotal.toFixed(2),
        sessionsCount: paidSessions.length,
        sessions: sessionDetails,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  // Inventory report route
  app.get("/api/reports/inventory", async (req, res) => {
    try {
      const items = await storage.getAllRefreshmentItems();
      const customers = await storage.getAllCustomers();
      
      // Calculate items sold today
      const itemsSold = new Map<string, number>();
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      // Get all customer refreshments and filter for today
      for (const customer of customers) {
        const refreshments = await storage.getCustomerRefreshments(customer.id);
        const todayRefreshments = refreshments.filter(ref => {
          const refDate = new Date(ref.createdAt);
          refDate.setHours(0, 0, 0, 0);
          return refDate.getTime() === today.getTime();
        });
        
        for (const ref of todayRefreshments) {
          const current = itemsSold.get(ref.itemId) || 0;
          itemsSold.set(ref.itemId, current + ref.quantity);
        }
      }
      
      const inventoryReport = items.map(item => ({
        id: item.id,
        name: item.name,
        category: item.category,
        currentStock: item.stock,
        soldToday: itemsSold.get(item.id) || 0,
        price: parseFloat(item.price),
      }));
      
      res.json(inventoryReport);
    } catch (error: any) {
      res.status(500).json({ error: error.message });
    }
  });

  const httpServer = createServer(app);
  return httpServer;
}
