import { supabase } from "@/lib/supabase-server";
import Anthropic from "@anthropic-ai/sdk";
import { db } from "@/db";
import { receipts, receiptItems } from "@/db/schema";

const anthropic = new Anthropic({
    apiKey: process.env.ANTHROPIC_API_KEY,
});

export async function POST(request: Request) {
    try {
        const { imagePath } = await request.json();
        const { data, error } = await supabase.storage
            .from("receipts")
            .download(imagePath);

        if (error) {
            return Response.json({ error: error.message }, { status: 500 });
        }

        const arrayBuffer = await data.arrayBuffer();
        const base64 = Buffer.from(arrayBuffer).toString("base64");

        const message = await anthropic.messages.create({
            model: "claude-sonnet-4-6",
            max_tokens: 4096,
            tools: [{
                name: "record_receipt",
                description: "Record the parsed receipt data",
                input_schema: {
                    type: "object",
                    properties: {
                        items: {
                            type: "array",
                            items: {
                                type: "object",
                                properties: {
                                    raw_name: { type: "string" },
                                    expanded_name: { type: "string" },
                                    total: { type: "number" },
                                    raw_code: { type: "string" },
                                    quantity: { type: "number" },
                                    unit_price: { type: "number" },
                                    needs_review: { type: "boolean" },
                                }
                            }
                        },
                        receipt: {
                            type: "object",
                            properties: {
                                store_location: { type: "string" },
                                purchased_at: { type: "string" },
                                subtotal: { type: "number" },
                                tax: { type: "number" },
                                total: { type: "number" }
                            }
                        }
                    }
                }
            }],
            tool_choice: { type: "tool", name: "record_receipt" },
            messages: [{
                role: "user",
                content: [
                    {
                        type: "image",
                        source: {
                            type: "base64",
                            media_type: "image/jpeg",
                            data: base64,
                        },
                    },
                    {
                        type: "text",
                        text: "This is a Costco receipt. Extract every line item including the raw printed code and name exactly as shown, expand the abbreviated name into a full product name, and capture the receipt totals and store location. Set needs_review to true for any item you are uncertain about.",
                    },
                ],
            }],
        });

        const toolBlock = message.content[0] as Anthropic.ToolUseBlock;
        const input = toolBlock.input as { items: any[]; receipt: any };
        const items = input.items;
        const receipt = input.receipt;

        const [newReceipt] = await db.insert(receipts).values({
            userId: "00000000-0000-0000-0000-000000000000",
            imageUrl: imagePath,
            storeLocation: receipt.store_location,
            purchasedAt: receipt.purchased_at && !isNaN(new Date(receipt.purchased_at).getTime()) ? new Date(receipt.purchased_at) : null,
            subtotal: receipt.subtotal,
            tax: receipt.tax,
            total: receipt.total,
            rawParseResult: input,
        }).returning();

        for (const item of items) {
            await db.insert(receiptItems).values({
                receiptId: newReceipt.id,
                rawName: item.raw_name,
                expandedName: item.expanded_name,
                rawCode: item.raw_code,
                quantity: item.quantity,
                unitPrice: item.unit_price,
                total: item.total,
                needsReview: item.needs_review,
            });
        }

        return Response.json({ receiptId: newReceipt.id });
    } catch (error) {
        return Response.json({ error: String(error) }, { status: 500 });
    }
}
