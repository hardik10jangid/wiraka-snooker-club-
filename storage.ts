import { 
  type Customer, type InsertCustomer,
  type Session, type InsertSession,
  type Transaction, type InsertTransaction,
  type RefreshmentItem, type InsertRefreshmentItem,
  type CustomerRefreshment, type InsertCustomerRefreshment, type CustomerRefreshmentWithItem,
  type Expenditure, type InsertExpenditure,
  type Attendance, type InsertAttendance,
  type SessionParticipant, type InsertSessionParticipant,
  type User, type InsertUser,
  type CustomerMetrics,
  customers, sessions, transactions, refreshmentItems, customerRefreshments, expenditures, attendance, sessionParticipants, users
} from "@shared/schema";
import { db, pool } from "db";
import { eq, and, gte, lte, lt, like, or, sql } from "drizzle-orm";
import { getBusinessDayBoundaries } from "./time-utils";

export { pool };

export interface IStorage {
  // Customer operations
  getCustomer(id: string): Promise<Customer | undefined>;
  getCustomerByPhone(phone: string): Promise<Customer | undefined>;
  getAllCustomers(): Promise<Customer[]>;
  searchCustomers(query: string): Promise<Customer[]>;
  createCustomer(customer: InsertCustomer): Promise<Customer>;
  updateCustomerDue(id: string, amount: number): Promise<Customer>;
  setCustomerDue(id: string, amount: number): Promise<Customer>;
  deleteCustomer(id: string): Promise<void>;
  getCustomerMetrics(customerId: string, date?: string): Promise<CustomerMetrics>;
  
  // Transaction operations
  createTransaction(transaction: InsertTransaction): Promise<Transaction>;
  getCustomerTransactions(customerId: string): Promise<Transaction[]>;
  getCustomerTransactionsByDate(customerId: string, date: string): Promise<Transaction[]>;
  getTodayTransactions(): Promise<Transaction[]>;
  getTransactionsByDate(date: Date): Promise<Transaction[]>;
  
  // Session operations
  createSession(session: InsertSession): Promise<Session>;
  getSession(id: string): Promise<Session | undefined>;
  getActiveSessions(): Promise<Session[]>;
  updateSessionCustomer(id: string, customerId: string): Promise<Session>;
  completeSession(id: string, endTime: Date, tableCharges: number, totalAmount: number, participantIds?: string[], markAsPaid?: boolean): Promise<Session>;
  markSessionPaid(id: string): Promise<Session>;
  getTodaySessions(): Promise<Session[]>;
  getSessionsByDate(date: Date): Promise<Session[]>;
  getPaidSessionsByDate(date: Date): Promise<Session[]>;
  getSessionsByCustomer(customerId: string): Promise<Session[]>;
  getSessionsByCustomerAndDate(customerId: string, date: string): Promise<Session[]>;
  
  // Rummy session operations
  createRummySession(tableId: number, customerIds: string[]): Promise<{ session: Session; participants: SessionParticipant[] }>;
  completeRummySession(id: string): Promise<Session>;
  getSessionParticipants(sessionId: string): Promise<SessionParticipant[]>;
  
  // Refreshment operations
  getAllRefreshmentItems(): Promise<RefreshmentItem[]>;
  getRefreshmentItem(id: string): Promise<RefreshmentItem | undefined>;
  createRefreshmentItem(item: InsertRefreshmentItem): Promise<RefreshmentItem>;
  updateRefreshmentItem(id: string, item: Partial<InsertRefreshmentItem>): Promise<RefreshmentItem>;
  updateRefreshmentStock(id: string, stock: number): Promise<RefreshmentItem>;
  decrementRefreshmentStock(id: string, quantity: number): Promise<RefreshmentItem>;
  deleteRefreshmentItem(id: string): Promise<void>;
  
  // Customer refreshment operations
  addRefreshmentToCustomer(customerRefreshment: InsertCustomerRefreshment): Promise<CustomerRefreshment>;
  getCustomerRefreshments(customerId: string): Promise<CustomerRefreshmentWithItem[]>;
  getCustomerRefreshmentsByDate(customerId: string, date: string): Promise<CustomerRefreshmentWithItem[]>;
  getUnpaidCustomerRefreshments(customerId: string): Promise<CustomerRefreshment[]>;
  markCustomerRefreshmentsPaid(customerId: string): Promise<void>;
  
  // Expenditure operations
  createExpenditure(expenditure: InsertExpenditure): Promise<Expenditure>;
  getTodayExpenditures(): Promise<Expenditure[]>;
  getExpendituresByDate(date: Date): Promise<Expenditure[]>;
  getAllExpenditures(): Promise<Expenditure[]>;
  updateExpenditure(id: string, expenditure: Partial<InsertExpenditure>): Promise<Expenditure>;
  deleteExpenditure(id: string): Promise<void>;
  
  // Attendance operations
  markAttendance(attendance: InsertAttendance): Promise<Attendance>;
  getTodayAttendance(): Promise<Attendance[]>;
  getCustomerAttendance(customerId: string, startDate: Date, endDate: Date): Promise<Attendance[]>;
  
  // User operations
  createUser(user: InsertUser & { password: string }): Promise<User>;
  getUser(id: string): Promise<User | undefined>;
  getUserByUsername(username: string): Promise<User | undefined>;
  getAllUsers(): Promise<User[]>;
  updateUser(id: string, updates: Partial<InsertUser>): Promise<User>;
  updateUserProfile(id: string, name: string): Promise<User>;
  updateUserPassword(id: string, newPassword: string): Promise<User>;
  deleteUser(id: string): Promise<void>;
  
  // Initialization
  initializeDefaults(): Promise<void>;
}

export class DbStorage implements IStorage {
  async initializeDefaults(): Promise<void> {
    await this.initializeDefaultItems();
    await this.initializeDefaultAdmin();
  }

  private async initializeDefaultItems(): Promise<void> {
    const existingItems = await db.select().from(refreshmentItems).limit(1);
    if (existingItems.length > 0) return;

    const defaultItems: InsertRefreshmentItem[] = [
      { name: "Coca Cola", price: "40.00", category: "Soft Drink", stock: 50 },
      { name: "Pepsi", price: "40.00", category: "Soft Drink", stock: 40 },
      { name: "Sprite", price: "40.00", category: "Soft Drink", stock: 45 },
      { name: "Lays Chips", price: "20.00", category: "Snacks", stock: 60 },
      { name: "Kurkure", price: "20.00", category: "Snacks", stock: 50 },
      { name: "Cigarette", price: "15.00", category: "Tobacco", stock: 100 },
    ];

    await db.insert(refreshmentItems).values(defaultItems);
  }

  private async initializeDefaultAdmin(): Promise<void> {
    const existingAdmin = await db
      .select()
      .from(users)
      .where(eq(users.role, 'admin'))
      .limit(1);
    
    if (existingAdmin.length > 0) return;

    const defaultPassword = process.env.DEFAULT_ADMIN_PASSWORD || 'admin123';
    
    if (process.env.NODE_ENV !== 'production' && defaultPassword === 'admin123') {
      console.warn('⚠️  WARNING: Using default admin password "admin123". Please change it after first login!');
    }

    const bcrypt = await import('bcryptjs');
    const passwordHash = await bcrypt.hash(defaultPassword, 10);

    await db.insert(users).values({
      username: 'admin',
      passwordHash,
      name: 'Admin',
      role: 'admin',
    });

    console.log('✓ Default admin user created (username: admin)');
  }

  // Customer operations
  async getCustomer(id: string): Promise<Customer | undefined> {
    const result = await db.select().from(customers).where(eq(customers.id, id)).limit(1);
    return result[0];
  }

  async getCustomerByPhone(phone: string): Promise<Customer | undefined> {
    const result = await db.select().from(customers).where(eq(customers.phone, phone)).limit(1);
    return result[0];
  }

  async getAllCustomers(): Promise<Customer[]> {
    return await db.select().from(customers);
  }

  async searchCustomers(query: string): Promise<Customer[]> {
    return await db.select().from(customers).where(
      or(
        like(customers.name, `%${query}%`),
        like(customers.phone, `%${query}%`)
      )
    );
  }

  async createCustomer(insertCustomer: InsertCustomer): Promise<Customer> {
    const result = await db.insert(customers).values(insertCustomer).returning();
    return result[0];
  }

  async updateCustomerDue(id: string, amount: number): Promise<Customer> {
    // Use SQL to atomically update the due amount to prevent race conditions
    // This ensures that concurrent updates don't overwrite each other
    const result = await db.update(customers)
      .set({ 
        dueAmount: sql`due_amount + ${amount}`,
        lastVisit: new Date()
      })
      .where(eq(customers.id, id))
      .returning();
    
    if (!result[0]) throw new Error("Customer not found");
    
    console.log(`[DEBUG] updateCustomerDue: customer=${id}, amount=${amount}, newDue=${result[0].dueAmount}`);
    
    return result[0];
  }

  // Session operations
  async createSession(insertSession: InsertSession): Promise<Session> {
    const result = await db.insert(sessions).values(insertSession).returning();
    return result[0];
  }

  async getSession(id: string): Promise<Session | undefined> {
    const result = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
    return result[0];
  }

  async getActiveSessions(): Promise<Session[]> {
    return await db.select().from(sessions).where(sql`${sessions.endTime} IS NULL`);
  }

  async updateSessionCustomer(id: string, customerId: string): Promise<Session> {
    const result = await db.update(sessions)
      .set({ customerId })
      .where(eq(sessions.id, id))
      .returning();
    
    return result[0];
  }

  async completeSession(
    id: string,
    endTime: Date,
    tableCharges: number,
    totalAmount: number,
    participantIds: string[] = [],
    markAsPaid: boolean = false
  ): Promise<Session> {
    const session = await this.getSession(id);
    if (!session) throw new Error("Session not found");

    const startTime = new Date(session.startTime);
    const duration = Math.floor((endTime.getTime() - startTime.getTime()) / 1000 / 60);

    // Execute everything in a transaction for atomicity
    return await db.transaction(async (tx) => {
      const playerCount = participantIds.length || 1;
      
      // Update session
      const result = await tx.update(sessions)
        .set({
          endTime,
          duration,
          tableCharges: tableCharges.toFixed(2),
          totalAmount: totalAmount.toFixed(2),
          playerCount,
          paid: markAsPaid,
          paidAt: markAsPaid ? new Date() : null,
          customerId: participantIds.length > 0 ? participantIds[0] : session.customerId,
        })
        .where(eq(sessions.id, id))
        .returning();

      // Handle multi-player sessions (doubles for snooker/pool)
      if (participantIds.length > 0) {
        // Delete existing participants for this session
        await tx.delete(sessionParticipants).where(eq(sessionParticipants.sessionId, id));

        // Calculate charge split using integer paise to avoid rounding issues
        const totalPaise = Math.round(tableCharges * 100);
        const perPlayerPaise = Math.floor(totalPaise / participantIds.length);
        const remainder = totalPaise - (perPlayerPaise * participantIds.length);

        // Create participant entries with balanced contributions
        const participantValues = participantIds.map((customerId, index) => {
          // Distribute remainder paise to first players
          const contributionPaise = perPlayerPaise + (index < remainder ? 1 : 0);
          const contribution = (contributionPaise / 100).toFixed(2);

          return {
            sessionId: id,
            customerId,
            contribution,
            entryFeePaid: markAsPaid,
          };
        });

        await tx.insert(sessionParticipants).values(participantValues).returning();

        // Update customer dues if session is unpaid
        if (!markAsPaid) {
          for (const participant of participantValues) {
            await tx.update(customers)
              .set({
                dueAmount: sql`due_amount + ${parseFloat(participant.contribution)}`,
                lastVisit: new Date(),
              })
              .where(eq(customers.id, participant.customerId));
          }
        }
      } else {
        // Legacy single-player path (backwards compatibility)
        if (session.customerId && !markAsPaid) {
          await tx.update(customers)
            .set({
              dueAmount: sql`due_amount + ${tableCharges}`,
              lastVisit: new Date(),
            })
            .where(eq(customers.id, session.customerId));
        }
      }

      return result[0];
    });
  }

  async setCustomerDue(id: string, amount: number): Promise<Customer> {
    const result = await db.update(customers)
      .set({ 
        dueAmount: amount.toFixed(2),
        lastVisit: new Date()
      })
      .where(eq(customers.id, id))
      .returning();
    
    return result[0];
  }

  async getCustomerMetrics(customerId: string, date?: string): Promise<CustomerMetrics> {
    let refreshmentsWhere;
    let dateFilter;
    
    if (date) {
      const boundaries = getBusinessDayBoundaries(date);
      
      if (!boundaries) {
        throw new Error("Invalid date provided");
      }
      
      const { startOfDay, endOfDay } = boundaries;
      
      dateFilter = or(
        and(
          gte(sessions.startTime, startOfDay),
          lte(sessions.startTime, endOfDay)
        ),
        and(
          lt(sessions.startTime, startOfDay),
          or(
            sql`${sessions.endTime} IS NULL`,
            gte(sessions.endTime, startOfDay)
          )
        )
      );
      
      refreshmentsWhere = and(
        eq(customerRefreshments.customerId, customerId),
        gte(customerRefreshments.createdAt, startOfDay),
        lte(customerRefreshments.createdAt, endOfDay)
      );
    } else {
      refreshmentsWhere = eq(customerRefreshments.customerId, customerId);
    }

    // Query 1: Get contributions from multi-player sessions where customer is a participant
    const participantSessionsWhere = dateFilter 
      ? and(eq(sessionParticipants.customerId, customerId), dateFilter)
      : eq(sessionParticipants.customerId, customerId);

    const participantResult = await db
      .select({
        total: sql<string>`COALESCE(SUM(CAST(${sessionParticipants.contribution} AS DECIMAL)), 0)`,
        count: sql<number>`COUNT(DISTINCT ${sessionParticipants.sessionId})`,
      })
      .from(sessionParticipants)
      .leftJoin(sessions, eq(sessions.id, sessionParticipants.sessionId))
      .where(participantSessionsWhere);

    // Query 2: Get charges from legacy single-player sessions (no participants, playerCount = 1 or NULL)
    const legacySessionsWhere = dateFilter
      ? and(
          eq(sessions.customerId, customerId),
          or(eq(sessions.playerCount, 1), sql`${sessions.playerCount} IS NULL`),
          sql`NOT EXISTS (SELECT 1 FROM ${sessionParticipants} WHERE ${sessionParticipants.sessionId} = ${sessions.id})`,
          dateFilter
        )
      : and(
          eq(sessions.customerId, customerId),
          or(eq(sessions.playerCount, 1), sql`${sessions.playerCount} IS NULL`),
          sql`NOT EXISTS (SELECT 1 FROM ${sessionParticipants} WHERE ${sessionParticipants.sessionId} = ${sessions.id})`
        );

    const legacyResult = await db
      .select({
        total: sql<string>`COALESCE(SUM(CAST(${sessions.tableCharges} AS DECIMAL)), 0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(sessions)
      .where(legacySessionsWhere);

    // Combine results
    const participantTotal = parseFloat(participantResult[0]?.total || "0");
    const legacyTotal = parseFloat(legacyResult[0]?.total || "0");
    const totalCharges = (participantTotal + legacyTotal).toFixed(2);
    
    const participantCount = participantResult[0]?.count || 0;
    const legacyCount = legacyResult[0]?.count || 0;
    const totalCount = participantCount + legacyCount;

    const refreshmentsResult = await db
      .select({
        total: sql<string>`COALESCE(SUM(${customerRefreshments.price} * ${customerRefreshments.quantity}), 0)`,
        count: sql<number>`COUNT(*)`,
      })
      .from(customerRefreshments)
      .where(refreshmentsWhere);

    const customer = await this.getCustomer(customerId);

    return {
      totals: {
        tableCharges: totalCharges,
        refreshments: refreshmentsResult[0]?.total || "0",
      },
      counts: {
        sessions: totalCount,
        refreshments: refreshmentsResult[0]?.count || 0,
      },
      lastVisit: customer?.lastVisit?.toISOString() || null,
    };
  }

  async deleteCustomer(id: string): Promise<void> {
    await db.transaction(async (tx) => {
      const customerResult = await tx.select().from(customers).where(eq(customers.id, id)).limit(1);
      const customer = customerResult[0];
      
      if (!customer) {
        throw new Error("Customer not found");
      }

      const activeSessions = await tx.select()
        .from(sessions)
        .where(and(
          eq(sessions.customerId, id),
          sql`${sessions.endTime} IS NULL`
        ));
      
      if (activeSessions.length > 0) {
        throw new Error("Cannot delete customer with active sessions");
      }

      const dueAmount = parseFloat(customer.dueAmount);
      if (dueAmount > 0) {
        throw new Error("Cannot delete customer with outstanding dues");
      }

      await tx.delete(customerRefreshments).where(eq(customerRefreshments.customerId, id));
      await tx.delete(transactions).where(eq(transactions.customerId, id));
      await tx.delete(sessions).where(eq(sessions.customerId, id));
      await tx.delete(attendance).where(eq(attendance.customerId, id));
      await tx.delete(customers).where(eq(customers.id, id));
    });
  }

  // Transaction operations
  async createTransaction(insertTransaction: InsertTransaction): Promise<Transaction> {
    const result = await db.insert(transactions).values(insertTransaction).returning();
    
    console.log(`[DEBUG] createTransaction: type=${insertTransaction.type}, amount=${insertTransaction.amount}, customerId=${insertTransaction.customerId}`);
    
    // Update customer due based on transaction type
    if (insertTransaction.type === 'payment' || insertTransaction.type === 'deposit') {
      // Reduce due
      await this.updateCustomerDue(insertTransaction.customerId, -parseFloat(insertTransaction.amount.toString()));
    } else if (insertTransaction.type === 'adjustment') {
      // Adjust due
      await this.updateCustomerDue(insertTransaction.customerId, parseFloat(insertTransaction.amount.toString()));
    }
    
    return result[0];
  }

  async getCustomerTransactions(customerId: string): Promise<Transaction[]> {
    return await db.select().from(transactions)
      .where(eq(transactions.customerId, customerId))
      .orderBy(sql`${transactions.createdAt} DESC`);
  }

  async getCustomerTransactionsByDate(customerId: string, date: string): Promise<Transaction[]> {
    const boundaries = getBusinessDayBoundaries(date);
    
    if (!boundaries) {
      throw new Error("Invalid date provided");
    }
    
    const { startOfDay, endOfDay } = boundaries;
    
    return await db.select().from(transactions)
      .where(
        and(
          eq(transactions.customerId, customerId),
          gte(transactions.createdAt, startOfDay),
          lte(transactions.createdAt, endOfDay)
        )
      )
      .orderBy(sql`${transactions.createdAt} DESC`);
  }

  async getTodayTransactions(): Promise<Transaction[]> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    return await db.select().from(transactions).where(
      and(
        gte(transactions.createdAt, today),
        lte(transactions.createdAt, tomorrow)
      )
    );
  }

  async getTransactionsByDate(date: Date): Promise<Transaction[]> {
    const targetDate = new Date(date);
    targetDate.setHours(0, 0, 0, 0);
    const nextDay = new Date(targetDate);
    nextDay.setDate(nextDay.getDate() + 1);
    
    return await db.select().from(transactions).where(
      and(
        gte(transactions.createdAt, targetDate),
        lt(transactions.createdAt, nextDay)
      )
    );
  }

  async markSessionPaid(id: string): Promise<Session> {
    const session = await this.getSession(id);
    if (!session) throw new Error("Session not found");
    
    // Guard against double payment (prevent duplicate due deductions)
    if (session.paid) {
      return session;
    }
    
    // Execute in transaction for atomicity
    return await db.transaction(async (tx) => {
      // Mark session as paid
      const result = await tx.update(sessions)
        .set({ 
          paid: true,
          paidAt: new Date()
        })
        .where(eq(sessions.id, id))
        .returning();
      
      // Check if this session has participants (doubles/multi-player)
      const participants = await tx.select()
        .from(sessionParticipants)
        .where(eq(sessionParticipants.sessionId, id));
      
      if (participants.length > 0) {
        // Multi-player session: deduct each participant's contribution from their dues
        for (const participant of participants) {
          await tx.update(customers)
            .set({
              dueAmount: sql`due_amount - ${parseFloat(participant.contribution)}`,
              lastVisit: new Date(),
            })
            .where(eq(customers.id, participant.customerId));
        }
        
        // Mark participants as paid
        await tx.update(sessionParticipants)
          .set({ entryFeePaid: true })
          .where(eq(sessionParticipants.sessionId, id));
      } else {
        // Legacy single-player session: deduct from primary customer
        if (session.customerId && session.tableCharges) {
          await tx.update(customers)
            .set({
              dueAmount: sql`due_amount - ${parseFloat(session.tableCharges)}`,
              lastVisit: new Date(),
            })
            .where(eq(customers.id, session.customerId));
        }
      }
      
      return result[0];
    });
  }

  async getTodaySessions(): Promise<Session[]> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    return await db.select().from(sessions).where(
      and(
        gte(sessions.startTime, today),
        lte(sessions.startTime, tomorrow)
      )
    );
  }

  async getSessionsByDate(date: Date): Promise<Session[]> {
    const targetDate = new Date(date);
    targetDate.setHours(0, 0, 0, 0);
    const nextDay = new Date(targetDate);
    nextDay.setDate(nextDay.getDate() + 1);
    
    return await db.select().from(sessions).where(
      and(
        gte(sessions.startTime, targetDate),
        lt(sessions.startTime, nextDay)
      )
    );
  }

  async getPaidSessionsByDate(date: Date): Promise<Session[]> {
    const targetDate = new Date(date);
    targetDate.setHours(0, 0, 0, 0);
    const nextDay = new Date(targetDate);
    nextDay.setDate(nextDay.getDate() + 1);
    
    return await db.select().from(sessions).where(
      and(
        eq(sessions.paid, true),
        gte(sessions.paidAt, targetDate),
        lt(sessions.paidAt, nextDay)
      )
    );
  }

  async getSessionsByCustomer(customerId: string): Promise<Session[]> {
    // Query 1: Sessions where customer is a participant (multi-player)
    const participantSessionsRaw = await db
      .select()
      .from(sessionParticipants)
      .innerJoin(sessions, eq(sessions.id, sessionParticipants.sessionId))
      .where(eq(sessionParticipants.customerId, customerId));

    // Map participant sessions to override tableCharges with contribution
    const participantSessions = participantSessionsRaw.map(row => ({
      ...row.sessions,
      tableCharges: row.session_participants.contribution, // Override with participant's contribution
      paid: row.session_participants.entryFeePaid, // Override with participant's paid status
    }));

    // Query 2: Legacy single-player sessions (no participants, playerCount = 1 or NULL)
    const legacySessions = await db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.customerId, customerId),
          or(eq(sessions.playerCount, 1), sql`${sessions.playerCount} IS NULL`),
          sql`NOT EXISTS (SELECT 1 FROM ${sessionParticipants} WHERE ${sessionParticipants.sessionId} = ${sessions.id})`
        )
      );

    // Combine and sort by start time (most recent first)
    const allSessions = [...participantSessions, ...legacySessions];
    allSessions.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
    
    return allSessions;
  }

  async getSessionsByCustomerAndDate(customerId: string, date: string): Promise<Session[]> {
    const boundaries = getBusinessDayBoundaries(date);
    
    if (!boundaries) {
      throw new Error("Invalid date provided");
    }
    
    const { startOfDay, endOfDay } = boundaries;

    const dateFilter = or(
      and(
        gte(sessions.startTime, startOfDay),
        lte(sessions.startTime, endOfDay)
      ),
      and(
        lt(sessions.startTime, startOfDay),
        or(
          sql`${sessions.endTime} IS NULL`,
          gte(sessions.endTime, startOfDay)
        )
      )
    );
    
    // Query 1: Sessions where customer is a participant (multi-player)
    const participantSessionsRaw = await db
      .select()
      .from(sessionParticipants)
      .innerJoin(sessions, eq(sessions.id, sessionParticipants.sessionId))
      .where(and(eq(sessionParticipants.customerId, customerId), dateFilter));

    // Map participant sessions to override tableCharges with contribution
    const participantSessions = participantSessionsRaw.map(row => ({
      ...row.sessions,
      tableCharges: row.session_participants.contribution, // Override with participant's contribution
      paid: row.session_participants.entryFeePaid, // Override with participant's paid status
    }));

    // Query 2: Legacy single-player sessions (no participants, playerCount = 1 or NULL)
    const legacySessions = await db
      .select()
      .from(sessions)
      .where(
        and(
          eq(sessions.customerId, customerId),
          or(eq(sessions.playerCount, 1), sql`${sessions.playerCount} IS NULL`),
          sql`NOT EXISTS (SELECT 1 FROM ${sessionParticipants} WHERE ${sessionParticipants.sessionId} = ${sessions.id})`,
          dateFilter
        )
      );

    // Combine and sort by start time (most recent first)
    const allSessions = [...participantSessions, ...legacySessions];
    allSessions.sort((a, b) => new Date(b.startTime).getTime() - new Date(a.startTime).getTime());
    
    return allSessions;
  }

  // Rummy session operations
  async createRummySession(tableId: number, customerIds: string[]): Promise<{ session: Session; participants: SessionParticipant[] }> {
    // Validate number of players
    if (customerIds.length < 3 || customerIds.length > 12) {
      throw new Error("Rummy requires 3-12 players");
    }

    // Execute all operations atomically in a single transaction
    const result = await db.transaction(async (tx) => {
      // Validate all customers exist (inside transaction)
      const customersResult = await tx.select().from(customers).where(
        or(...customerIds.map(id => eq(customers.id, id)))
      );
      
      if (customersResult.length !== customerIds.length) {
        throw new Error("One or more customers not found");
      }

      // Check if table is already in use (inside transaction to prevent race condition)
      const activeOnTable = await tx.select().from(sessions).where(
        and(
          eq(sessions.tableId, tableId),
          sql`${sessions.endTime} IS NULL`
        )
      );
      
      if (activeOnTable.length > 0) {
        throw new Error("Table is already in use");
      }

      // Create the Rummy session
      const sessionResult = await tx.insert(sessions).values({
        gameType: "rummy",
        tableId: tableId,
        tableType: tableId === 1 ? "Snooker Table 1" : "Snooker Table 2",
        startTime: new Date(),
        totalAmount: (customerIds.length * 50).toFixed(2),
      }).returning();
      
      const session = sessionResult[0];

      // Create participant records
      const participantValues: InsertSessionParticipant[] = customerIds.map(customerId => ({
        sessionId: session.id,
        customerId,
        contribution: "50.00",
        entryFeePaid: true,
      }));

      const participantsResult = await tx.insert(sessionParticipants).values(participantValues).returning();

      // Charge each player ₹50 to their due amount (atomic updates)
      for (const customerId of customerIds) {
        await tx.update(customers)
          .set({ 
            dueAmount: sql`due_amount + 50`,
            lastVisit: new Date()
          })
          .where(eq(customers.id, customerId));
        
        // Create transaction record for auditing
        await tx.insert(transactions).values({
          customerId,
          type: "rummy_fee",
          amount: "50.00",
          description: `Rummy ${tableId === 1 ? 'S-1' : 'M-1'} entry fee`,
        });
      }

      return { session, participants: participantsResult };
    });

    return result;
  }

  async completeRummySession(id: string): Promise<Session> {
    const session = await this.getSession(id);
    if (!session) throw new Error("Session not found");
    
    if (session.gameType !== "rummy") {
      throw new Error("Not a Rummy session");
    }

    if (session.endTime) {
      throw new Error("Session already completed");
    }

    const endTime = new Date();
    const startTime = new Date(session.startTime);
    const duration = Math.floor((endTime.getTime() - startTime.getTime()) / 1000 / 60);

    // Rummy sessions should remain unpaid - charges go to customer dues
    const result = await db.update(sessions)
      .set({
        endTime,
        duration,
        paid: false,
      })
      .where(eq(sessions.id, id))
      .returning();
    
    return result[0];
  }

  async getSessionParticipants(sessionId: string): Promise<SessionParticipant[]> {
    return await db.select().from(sessionParticipants).where(eq(sessionParticipants.sessionId, sessionId));
  }

  // Refreshment operations
  async getAllRefreshmentItems(): Promise<RefreshmentItem[]> {
    return await db.select().from(refreshmentItems);
  }

  async getRefreshmentItem(id: string): Promise<RefreshmentItem | undefined> {
    const result = await db.select().from(refreshmentItems).where(eq(refreshmentItems.id, id)).limit(1);
    return result[0];
  }

  async createRefreshmentItem(insertItem: InsertRefreshmentItem): Promise<RefreshmentItem> {
    const result = await db.insert(refreshmentItems).values(insertItem).returning();
    return result[0];
  }

  async updateRefreshmentStock(id: string, stock: number): Promise<RefreshmentItem> {
    const result = await db.update(refreshmentItems)
      .set({ stock })
      .where(eq(refreshmentItems.id, id))
      .returning();
    
    return result[0];
  }

  async decrementRefreshmentStock(id: string, quantity: number): Promise<RefreshmentItem> {
    const item = await this.getRefreshmentItem(id);
    if (!item) throw new Error("Item not found");
    
    const newStock = Math.max(0, item.stock - quantity);
    
    const result = await db.update(refreshmentItems)
      .set({ stock: newStock })
      .where(eq(refreshmentItems.id, id))
      .returning();
    
    return result[0];
  }

  async updateRefreshmentItem(id: string, updates: Partial<InsertRefreshmentItem>): Promise<RefreshmentItem> {
    const result = await db.update(refreshmentItems)
      .set(updates)
      .where(eq(refreshmentItems.id, id))
      .returning();
    
    return result[0];
  }

  async deleteRefreshmentItem(id: string): Promise<void> {
    await db.delete(refreshmentItems).where(eq(refreshmentItems.id, id));
  }

  // Customer refreshment operations
  async addRefreshmentToCustomer(insertCustomerRefreshment: InsertCustomerRefreshment): Promise<CustomerRefreshment> {
    const result = await db.insert(customerRefreshments).values(insertCustomerRefreshment).returning();
    
    // Decrement stock
    await this.decrementRefreshmentStock(insertCustomerRefreshment.itemId, insertCustomerRefreshment.quantity);
    
    // Add to customer due if not paid
    if (!insertCustomerRefreshment.paid) {
      const amount = parseFloat(insertCustomerRefreshment.price) * insertCustomerRefreshment.quantity;
      console.log(`[DEBUG] Adding refreshment to customer ${insertCustomerRefreshment.customerId}: amount=${amount}, paid=${insertCustomerRefreshment.paid}`);
      await this.updateCustomerDue(insertCustomerRefreshment.customerId, amount);
    } else {
      console.log(`[DEBUG] Refreshment marked as paid, not adding to due: customerId=${insertCustomerRefreshment.customerId}, amount=${parseFloat(insertCustomerRefreshment.price) * insertCustomerRefreshment.quantity}`);
    }
    
    return result[0];
  }

  async getCustomerRefreshments(customerId: string): Promise<CustomerRefreshmentWithItem[]> {
    const results = await db
      .select({
        id: customerRefreshments.id,
        customerId: customerRefreshments.customerId,
        itemId: customerRefreshments.itemId,
        itemName: refreshmentItems.name,
        quantity: customerRefreshments.quantity,
        price: customerRefreshments.price,
        paid: customerRefreshments.paid,
        createdAt: customerRefreshments.createdAt,
      })
      .from(customerRefreshments)
      .leftJoin(refreshmentItems, eq(customerRefreshments.itemId, refreshmentItems.id))
      .where(eq(customerRefreshments.customerId, customerId))
      .orderBy(sql`${customerRefreshments.createdAt} DESC`);
    
    return results as CustomerRefreshmentWithItem[];
  }

  async getCustomerRefreshmentsByDate(customerId: string, date: string): Promise<CustomerRefreshmentWithItem[]> {
    const boundaries = getBusinessDayBoundaries(date);
    
    if (!boundaries) {
      throw new Error("Invalid date provided");
    }
    
    const { startOfDay, endOfDay } = boundaries;
    
    const results = await db
      .select({
        id: customerRefreshments.id,
        customerId: customerRefreshments.customerId,
        itemId: customerRefreshments.itemId,
        itemName: refreshmentItems.name,
        quantity: customerRefreshments.quantity,
        price: customerRefreshments.price,
        paid: customerRefreshments.paid,
        createdAt: customerRefreshments.createdAt,
      })
      .from(customerRefreshments)
      .leftJoin(refreshmentItems, eq(customerRefreshments.itemId, refreshmentItems.id))
      .where(
        and(
          eq(customerRefreshments.customerId, customerId),
          gte(customerRefreshments.createdAt, startOfDay),
          lte(customerRefreshments.createdAt, endOfDay)
        )
      )
      .orderBy(sql`${customerRefreshments.createdAt} DESC`);
    
    return results as CustomerRefreshmentWithItem[];
  }

  async getUnpaidCustomerRefreshments(customerId: string): Promise<CustomerRefreshment[]> {
    return await db.select().from(customerRefreshments).where(
      and(
        eq(customerRefreshments.customerId, customerId),
        eq(customerRefreshments.paid, false)
      )
    );
  }

  async markCustomerRefreshmentsPaid(customerId: string): Promise<void> {
    await db.update(customerRefreshments)
      .set({ paid: true })
      .where(and(
        eq(customerRefreshments.customerId, customerId),
        eq(customerRefreshments.paid, false)
      ));
  }

  // Expenditure operations
  async createExpenditure(insertExpenditure: InsertExpenditure): Promise<Expenditure> {
    const result = await db.insert(expenditures).values(insertExpenditure).returning();
    return result[0];
  }

  async getTodayExpenditures(): Promise<Expenditure[]> {
    return this.getExpendituresByDate(new Date());
  }

  async getExpendituresByDate(date: Date): Promise<Expenditure[]> {
    const startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);
    
    return await db.select().from(expenditures).where(
      and(
        gte(expenditures.date, startOfDay),
        lte(expenditures.date, endOfDay)
      )
    ).orderBy(sql`${expenditures.date} DESC`);
  }

  async getAllExpenditures(): Promise<Expenditure[]> {
    return await db.select().from(expenditures).orderBy(sql`${expenditures.date} DESC`);
  }

  async updateExpenditure(id: string, updates: Partial<InsertExpenditure>): Promise<Expenditure> {
    const result = await db.update(expenditures)
      .set(updates)
      .where(eq(expenditures.id, id))
      .returning();
    
    return result[0];
  }

  async deleteExpenditure(id: string): Promise<void> {
    await db.delete(expenditures).where(eq(expenditures.id, id));
  }

  // Attendance operations
  async markAttendance(insertAttendance: InsertAttendance): Promise<Attendance> {
    const result = await db.insert(attendance).values(insertAttendance).returning();
    return result[0];
  }

  async getTodayAttendance(): Promise<Attendance[]> {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    return await db.select().from(attendance).where(
      and(
        gte(attendance.date, today),
        lte(attendance.date, tomorrow)
      )
    );
  }

  async getCustomerAttendance(customerId: string, startDate: Date, endDate: Date): Promise<Attendance[]> {
    return await db.select().from(attendance).where(
      and(
        eq(attendance.customerId, customerId),
        gte(attendance.date, startDate),
        lte(attendance.date, endDate)
      )
    );
  }

  // User operations
  async createUser(userData: InsertUser & { password: string }): Promise<User> {
    const bcrypt = await import('bcryptjs');
    const passwordHash = await bcrypt.hash(userData.password, 10);
    
    const result = await db.insert(users).values({
      username: userData.username,
      passwordHash,
      name: userData.name,
      role: userData.role,
    }).returning();
    
    return result[0];
  }

  async getUserByUsername(username: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.username, username)).limit(1);
    return result[0];
  }

  async getAllUsers(): Promise<User[]> {
    return await db.select().from(users);
  }

  async updateUser(id: string, updates: Partial<InsertUser>): Promise<User> {
    const result = await db.update(users)
      .set(updates)
      .where(eq(users.id, id))
      .returning();
    
    if (!result[0]) throw new Error("User not found");
    return result[0];
  }

  async deleteUser(id: string): Promise<void> {
    await db.delete(users).where(eq(users.id, id));
  }

  async getUser(id: string): Promise<User | undefined> {
    const result = await db.select().from(users).where(eq(users.id, id)).limit(1);
    return result[0];
  }

  async updateUserProfile(id: string, name: string): Promise<User> {
    const result = await db.update(users)
      .set({ name })
      .where(eq(users.id, id))
      .returning();
    
    if (!result[0]) throw new Error("User not found");
    return result[0];
  }

  async updateUserPassword(id: string, newPassword: string): Promise<User> {
    // Hash the password internally to prevent accidental plaintext storage
    const bcrypt = await import('bcryptjs');
    const passwordHash = await bcrypt.hash(newPassword, 10);
    
    const result = await db.update(users)
      .set({ passwordHash })
      .where(eq(users.id, id))
      .returning();
    
    if (!result[0]) throw new Error("User not found");
    return result[0];
  }
}

export const storage = new DbStorage();

// Initialize default items on startup
storage.initializeDefaultItems().catch(console.error);
