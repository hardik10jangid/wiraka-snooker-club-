import { sql } from "drizzle-orm";
import { pgTable, text, varchar, integer, timestamp, decimal, boolean } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const customers = pgTable("customers", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  dueAmount: decimal("due_amount", { precision: 10, scale: 2 }).notNull().default("0"),
  lastVisit: timestamp("last_visit"),
});

export const sessions = pgTable("sessions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerId: varchar("customer_id"),
  gameType: text("game_type").notNull().default("snooker"), // 'snooker' or 'rummy'
  tableId: integer("table_id").notNull().default(1), // Physical table number (1 or 2)
  tableType: text("table_type").notNull(),
  playerCount: integer("player_count").default(1), // Number of players (1 for singles, 2 for doubles, 3-12 for Rummy)
  startTime: timestamp("start_time").notNull(),
  endTime: timestamp("end_time"),
  duration: integer("duration"),
  tableCharges: decimal("table_charges", { precision: 10, scale: 2 }),
  totalAmount: decimal("total_amount", { precision: 10, scale: 2 }),
  paid: boolean("paid").default(false),
  paidAt: timestamp("paid_at"),
});

// Session participants for multi-player games (Rummy, Snooker/Pool doubles)
export const sessionParticipants = pgTable("session_participants", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  sessionId: varchar("session_id").notNull(),
  customerId: varchar("customer_id").notNull(),
  contribution: decimal("contribution", { precision: 10, scale: 2 }).notNull().default("50"),
  entryFeePaid: boolean("entry_fee_paid").default(true),
  joinedAt: timestamp("joined_at").notNull().default(sql`now()`),
});

// Transactions for tracking payments, deposits, and manual adjustments
export const transactions = pgTable("transactions", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerId: varchar("customer_id").notNull(),
  type: text("type").notNull(), // 'payment', 'deposit', 'adjustment'
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  description: text("description"),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

export const refreshmentItems = pgTable("refreshment_items", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  name: text("name").notNull(),
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  category: text("category").notNull(),
  stock: integer("stock").notNull().default(0),
});

// Customer refreshments - linked to customers instead of sessions
export const customerRefreshments = pgTable("customer_refreshments", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerId: varchar("customer_id").notNull(),
  itemId: varchar("item_id").notNull(),
  quantity: integer("quantity").notNull(),
  price: decimal("price", { precision: 10, scale: 2 }).notNull(),
  paid: boolean("paid").default(false),
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

// Expenditures and overheads
export const expenditures = pgTable("expenditures", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  description: text("description").notNull(),
  amount: decimal("amount", { precision: 10, scale: 2 }).notNull(),
  category: text("category").notNull(), // 'overhead', 'expense', etc.
  date: timestamp("date").notNull().default(sql`now()`),
});

export const attendance = pgTable("attendance", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  customerId: varchar("customer_id").notNull(),
  date: timestamp("date").notNull(),
});

export const users = pgTable("users", {
  id: varchar("id").primaryKey().default(sql`gen_random_uuid()`),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  role: text("role").notNull(), // 'admin' or 'staff'
  createdAt: timestamp("created_at").notNull().default(sql`now()`),
});

const decimalStringSchema = z.union([z.string(), z.number()]).transform((v) => {
  const num = typeof v === "number" ? v : Number(v);
  return num.toFixed(2);
});

export const insertCustomerSchema = createInsertSchema(customers).omit({ id: true, dueAmount: true, lastVisit: true });
export const insertSessionSchema = createInsertSchema(sessions).omit({ id: true }).extend({
  startTime: z.coerce.date(),
  endTime: z.coerce.date().optional().nullable(),
  paidAt: z.coerce.date().optional().nullable(),
});
export const insertTransactionSchema = createInsertSchema(transactions).omit({ id: true, createdAt: true }).extend({
  amount: decimalStringSchema,
});
export const insertRefreshmentItemSchema = createInsertSchema(refreshmentItems).omit({ id: true }).extend({
  price: decimalStringSchema,
});
export const insertCustomerRefreshmentSchema = createInsertSchema(customerRefreshments).omit({ id: true, createdAt: true }).extend({
  price: decimalStringSchema,
});
export const insertExpenditureSchema = createInsertSchema(expenditures).omit({ id: true, date: true }).extend({
  amount: decimalStringSchema,
});
export const insertAttendanceSchema = createInsertSchema(attendance).omit({ id: true });
export const insertSessionParticipantSchema = createInsertSchema(sessionParticipants).omit({ id: true, joinedAt: true }).extend({
  contribution: decimalStringSchema,
});
export const insertUserSchema = createInsertSchema(users).omit({ id: true, createdAt: true, passwordHash: true }).extend({
  password: z.string().min(6, "Password must be at least 6 characters"),
  role: z.enum(["admin", "staff"]),
});

export const updateProfileSchema = z.object({
  name: z.string().min(1, "Name cannot be empty"),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, "Current password is required"),
  newPassword: z.string().min(6, "New password must be at least 6 characters"),
});

export const resetPasswordSchema = z.object({
  newPassword: z.string().min(6, "Password must be at least 6 characters"),
});

export type Customer = typeof customers.$inferSelect;
export type InsertCustomer = z.infer<typeof insertCustomerSchema>;
export type Session = typeof sessions.$inferSelect;
export type InsertSession = z.infer<typeof insertSessionSchema>;
export type Transaction = typeof transactions.$inferSelect;
export type InsertTransaction = z.infer<typeof insertTransactionSchema>;
export type RefreshmentItem = typeof refreshmentItems.$inferSelect;
export type InsertRefreshmentItem = z.infer<typeof insertRefreshmentItemSchema>;
export type CustomerRefreshment = typeof customerRefreshments.$inferSelect;
export type InsertCustomerRefreshment = z.infer<typeof insertCustomerRefreshmentSchema>;
export type CustomerRefreshmentWithItem = CustomerRefreshment & { itemName: string | null };
export type Expenditure = typeof expenditures.$inferSelect;
export type InsertExpenditure = z.infer<typeof insertExpenditureSchema>;
export type Attendance = typeof attendance.$inferSelect;
export type InsertAttendance = z.infer<typeof insertAttendanceSchema>;
export type SessionParticipant = typeof sessionParticipants.$inferSelect;
export type InsertSessionParticipant = z.infer<typeof insertSessionParticipantSchema>;
export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;

export type CustomerMetrics = {
  totals: {
    tableCharges: string;
    refreshments: string;
  };
  counts: {
    sessions: number;
    refreshments: number;
  };
  lastVisit: string | null;
};
