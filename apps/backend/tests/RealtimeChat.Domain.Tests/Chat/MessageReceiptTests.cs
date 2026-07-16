using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Domain.Tests.Chat;

public sealed class MessageReceiptTests
{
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
}
