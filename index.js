"use strict";

const { randomUUID } = require("node:crypto");
const { DynamoDBClient } = require("@aws-sdk/client-dynamodb");
const {
    DynamoDBDocumentClient,
    PutCommand,
    GetCommand
} = require("@aws-sdk/lib-dynamodb");
const { processShiftSwap } = require("./backend/backend.js");

const db = DynamoDBDocumentClient.from(new DynamoDBClient({}));

function respond(statusCode, result) {
    return {
        statusCode,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(result)
    };
}

exports.handler = async (event) => {
    const method = event.requestContext?.http?.method || event.httpMethod;
    const tableName = process.env.TABLE_NAME;

    if (method === "GET") {
        const transactionId = event.pathParameters?.transactionId?.trim();

        if (!transactionId) {
            return respond(400, {
                success: false,
                message: "Confirmation number is required."
            });
        }

        try {
            const { Item } = await db.send(new GetCommand({
                TableName: tableName,
                Key: { transactionId },
                ConsistentRead: true
            }));

            if (!Item) {
                return respond(404, {
                    success: false,
                    message: "No shift-swap request found for that confirmation number."
                });
            }

            return respond(200, { success: true, transaction: Item });
        } catch (error) {
            console.error("Shift-swap lookup failed:", error);
            return respond(500, {
                success: false,
                message: "Unable to look up the request. Please try again."
            });
        }
    }

    if (method !== "POST") {
        return respond(405, {
            success: false,
            message: "Only POST and GET requests are supported."
        });
    }

    let data;
    try {
        const body = event.isBase64Encoded
            ? Buffer.from(event.body || "", "base64").toString("utf8")
            : event.body;
        data = JSON.parse(body);
    } catch {
        return respond(400, {
            success: false,
            persisted: false,
            message: "Request body must contain valid JSON."
        });
    }

    if (!data || typeof data !== "object" || Array.isArray(data)) {
        return respond(400, {
            success: false,
            persisted: false,
            message: "Request body must be a JSON object."
        });
    }

    try {
        // Apply the existing shift-swap rules before writing anything.
        const result = processShiftSwap(data);
        if (!result.success) {
            return respond(400, { ...result, persisted: false });
        }

        const receivingWeeklyHours = Number(data.receivingWeeklyHours);
        if (!Number.isFinite(receivingWeeklyHours)) {
            return respond(400, {
                success: false,
                persisted: false,
                message: "Weekly hours must be a valid number."
            });
        }

        const transactionId = randomUUID();
        const transaction = {
            transactionId,
            requestId: result.requestId,
            requestingEmployeeId: String(data.requestingEmployeeId).trim(),
            receivingEmployeeId: String(data.receivingEmployeeId).trim(),
            requesterStart: data.requesterStart,
            requesterEnd: data.requesterEnd,
            receivingStart: data.receivingStart,
            receivingEnd: data.receivingEnd,
            receivingWeeklyHours,
            status: result.status,
            submittedAt: result.submittedAt,
            managerReviewRequired: result.managerReviewRequired,
            approvalPath: result.approvalPath
        };

        await db.send(new PutCommand({
            TableName: tableName,
            Item: transaction,
            ConditionExpression: "attribute_not_exists(transactionId)"
        }));

        // Confirm the save only after DynamoDB accepts the write.
        return respond(200, { ...result, transactionId, persisted: true });
    } catch (error) {
        console.error("Shift-swap save failed:", error);
        return respond(500, {
            success: false,
            persisted: false,
            message: "Unable to save the request. Please try again."
        });
    }
};