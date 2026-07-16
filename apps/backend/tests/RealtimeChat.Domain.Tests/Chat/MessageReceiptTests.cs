using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Domain.Tests.Chat;

public sealed class MessageReceiptTests
{
    [Fact]
    public void MarkDeliveredIsIdempotentAndNormalizesUtc()
    {
        var receipt = new MessageReceipt(Guid.NewGuid(), Guid.NewGuid());
        var deliveredAt = new DateTimeOffset(2026, 7, 16, 10, 0, 0, TimeSpan.FromHours(7));

        receipt.MarkDelivered(deliveredAt);
        receipt.MarkDelivered(deliveredAt.AddMinutes(1));

        Assert.Equal(deliveredAt.ToUniversalTime(), receipt.DeliveredAt);
    }

    [Fact]
    public void MarkReadAlsoMarksMessageDeliveredAndIsIdempotent()
    {
        var receipt = new MessageReceipt(Guid.NewGuid(), Guid.NewGuid());
        var firstRead = DateTimeOffset.UtcNow;

        receipt.MarkRead(firstRead);
        receipt.MarkRead(firstRead.AddMinutes(1));

        Assert.Equal(firstRead, receipt.DeliveredAt);
        Assert.Equal(firstRead, receipt.ReadAt);
    }

    [Fact]
    public void MarkReadRejectsTimestampBeforeDelivery()
    {
        var receipt = new MessageReceipt(Guid.NewGuid(), Guid.NewGuid());
        var deliveredAt = DateTimeOffset.UtcNow;
        receipt.MarkDelivered(deliveredAt);

        Assert.Throws<RealtimeChat.Domain.Common.DomainException>(() =>
            receipt.MarkRead(deliveredAt.AddMinutes(-1)));
    }
}
