using RealtimeChat.Domain.Chat;
using RealtimeChat.Domain.Common;

namespace RealtimeChat.Domain.Tests.Chat;

public sealed class MessageTests
{
    [Fact]
    public void TextMessageRejectsEmptyText()
    {
        Assert.Throws<DomainException>(() => CreateTextMessage("  "));
    }

    [Fact]
    public void TextMessageTrimsText()
    {
        var message = CreateTextMessage("  hello world  ");
        Assert.Equal("hello world", message.Text);
    }

    [Fact]
    public void SoftDeleteIsIdempotent()
    {
        var message = CreateTextMessage("hello");
        var firstDeletion = message.CreatedAt.AddMinutes(1);

        message.SoftDelete(firstDeletion);
        message.SoftDelete(firstDeletion.AddMinutes(1));

        Assert.Equal(firstDeletion, message.DeletedAt);
    }

    private static Message CreateTextMessage(string text) =>
        new(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            MessageType.Text, text, null, DateTimeOffset.UtcNow);
}
