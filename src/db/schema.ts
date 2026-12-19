import { integer, jsonb, pgTable, text, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  uid: text('uid').unique(),
  email: text('email').notNull().unique(),
  prn: text('prn').default(''),
  rollNo: text('roll_no').default(''),
  firstName: text('first_name').default(''),
  middleName: text('middle_name').default(''),
  lastName: text('last_name').default(''),
  name: text('name').default(''),
  collegeName: text('college_name').default(''),
  country: text('country').default(''),
  state: text('state').default(''),
  city: text('city').default(''),
  mobileNo: text('mobile_no').default(''),
  department: text('department').default(''),
  academicYear: text('academic_year').default(''),
  passwordHash: text('password_hash').default(''),
  role: text('role').default('STUDENT'),
  rewardPoints: integer('reward_points').default(0).notNull(),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const items = pgTable('items', {
  id: text('id').primaryKey(),
  type: text('type').notNull().default('LOST'),
  status: text('status').notNull().default('OPEN'),
  itemName: text('item_name').default(''),
  category: text('category').default(''),
  location: text('location').default(''),
  reportedById: text('reported_by_id').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const claims = pgTable('claims', {
  id: text('id').primaryKey(),
  itemId: text('item_id').default(''),
  claimantId: text('claimant_id').default(''),
  status: text('status').default('PENDING'),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const messages = pgTable('messages', {
  id: text('id').primaryKey(),
  senderId: text('sender_id').default(''),
  receiverId: text('receiver_id').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const feedbacks = pgTable('feedbacks', {
  id: text('id').primaryKey(),
  visibility: text('visibility').notNull().default('OWNER_ONLY'),
  userId: text('user_id').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const queries = pgTable('queries', {
  id: text('id').primaryKey(),
  visibility: text('visibility').notNull().default('OWNER_ONLY'),
  userId: text('user_id').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const activityLogs = pgTable('activity_logs', {
  id: text('id').primaryKey(),
  action: text('action').default('ACTIVITY'),
  actorId: text('actor_id').default(''),
  actorEmail: text('actor_email').default(''),
  targetType: text('target_type').default(''),
  targetId: text('target_id').default(''),
  summary: text('summary').default(''),
  data: jsonb('data').$type<Record<string, unknown>>().notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});
