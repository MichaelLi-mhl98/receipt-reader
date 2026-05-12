import { pgTable, uuid, text, timestamp, numeric, integer, boolean, jsonb } from "drizzle-orm/pg-core";

export const receipts = pgTable("receipts", {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull(),
    storeLocation: text("store_location"),
    imageUrl: text("image_url"),
    purchasedAt: timestamp("purchased_at"),
    subtotal: numeric("subtotal", { precision: 10, scale: 2 }),
    tax: numeric("tax", { precision: 10, scale: 2 }),
    total: numeric("total", { precision: 10, scale: 2 }),
    rawParseResult: jsonb("raw_parse_result"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const products = pgTable("products", {
    id: uuid("id").primaryKey().defaultRandom(),
    costcoItemCode: text("costco_item_code").unique(),
    canonicalName: text("canonical_name").notNull(),
    category: text("category"),
    estimatedShelfLifeDays: integer("estimated_shelf_life_days"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const receiptItems = pgTable("receipt_items", {
    id: uuid("id").primaryKey().defaultRandom(),
    receiptId: uuid("receipt_id").notNull().references(() => receipts.id),
    productId: uuid("product_id").references(() => products.id),
    rawCode: text("raw_code"),
    rawName: text("raw_name").notNull(),
    expandedName: text("expanded_name"),
    quantity: numeric("quantity", { precision: 10, scale: 2 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 10, scale: 2 }),
    total: numeric("total", { precision: 10, scale: 2 }).notNull(),
    needsReview: boolean("needs_review").default(false),
});
