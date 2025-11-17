import { storage } from "./storage";

async function seedAdmin() {
  try {
    // Check if admin already exists
    const existing = await storage.getUserByUsername("admin");
    if (existing) {
      console.log("Admin user already exists");
      return;
    }

    // Create default admin account
    const admin = await storage.createUser({
      username: "admin",
      password: "admin123",  // User should change this immediately
      name: "Administrator",
      role: "admin"
    });

    console.log("✓ Default admin account created");
    console.log("  Username: admin");
    console.log("  Password: admin123");
    console.log("  IMPORTANT: Change the password after first login!");
  } catch (error) {
    console.error("Error creating admin user:", error);
  }
  process.exit(0);
}

seedAdmin();
