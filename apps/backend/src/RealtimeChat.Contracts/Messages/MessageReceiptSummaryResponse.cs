namespace RealtimeChat.Contracts.Messages;

public sealed record MessageReceiptSummaryResponse(
    int RecipientCount,
    int DeliveredCount,
    int ReadCount);
