using RealtimeChat.Domain.Common;

namespace RealtimeChat.Domain.Chat;

public sealed class MessageReceipt
{
    private MessageReceipt() { }

    public MessageReceipt(Guid messageId, Guid userId)
    {
        if (messageId == Guid.Empty || userId == Guid.Empty)
            throw new DomainException("Message and user ids are required.");
        MessageId = messageId;
        UserId = userId;
    }

    public Guid MessageId { get; private set; }
    public Guid UserId { get; private set; }
    public DateTimeOffset? DeliveredAt { get; private set; }
    public DateTimeOffset? ReadAt { get; private set; }

    public void MarkDelivered(DateTimeOffset deliveredAt)
    {
        if (DeliveredAt.HasValue) return;
        var normalized = deliveredAt.ToUniversalTime();
        if (ReadAt.HasValue && normalized > ReadAt.Value)
            throw new DomainException("Delivery time cannot follow read time.");
        DeliveredAt = normalized;
    }

    public void MarkRead(DateTimeOffset readAt)
    {
        if (ReadAt.HasValue) return;
        if (DeliveredAt.HasValue && readAt < DeliveredAt.Value)
            throw new DomainException("Read time cannot predate delivery.");

        MarkDelivered(readAt);
        ReadAt = readAt.ToUniversalTime();
    }
}
