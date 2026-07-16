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
    public void TextMessageRejectsTextOverMaximumLength()
    {
        Assert.Throws<DomainException>(() => CreateTextMessage(new string('x', Message.MaxTextLength + 1)));
    }

    [Fact]
    public void MessageRejectsEmptyClientMessageId()
    {
        Assert.Throws<DomainException>(() => new Message(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.Empty,
            MessageType.Text, "hello", null, DateTimeOffset.UtcNow));
    }

    [Fact]
    public void EditTextUpdatesContentAndUtcTimestampWithoutChangingIdentity()
    {
        var message = CreateTextMessage("original");
        var id = message.Id;
        var clientId = message.ClientMessageId;
        var createdAt = message.CreatedAt;
        var editedAt = message.CreatedAt.AddMinutes(1).ToOffset(TimeSpan.FromHours(7));

        message.EditText("  edited  ", editedAt);

        Assert.Equal("edited", message.Text);
        Assert.Equal(editedAt.ToUniversalTime(), message.EditedAt);
        Assert.Equal(id, message.Id);
        Assert.Equal(clientId, message.ClientMessageId);
        Assert.Equal(createdAt, message.CreatedAt);
    }

    [Fact]
    public void DeletedMessageCannotBeEdited()
    {
        var message = CreateTextMessage("hello");
        message.SoftDelete(message.CreatedAt.AddMinutes(1));

        Assert.Throws<DomainException>(() =>
            message.EditText("edited", message.CreatedAt.AddMinutes(2)));
    }

    [Fact]
    public void SoftDeleteIsIdempotent()
    {
        var message = CreateTextMessage("hello");
        var firstDeletion = message.CreatedAt.AddMinutes(1);

        message.SoftDelete(firstDeletion);
        message.SoftDelete(firstDeletion.AddMinutes(1));

        Assert.Equal(firstDeletion, message.DeletedAt);
        Assert.Equal(message.CreatedAt.Offset, TimeSpan.Zero);
        Assert.Equal(firstDeletion.Offset, TimeSpan.Zero);
    }

    private static Message CreateTextMessage(string text) =>
        new(
            Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(), Guid.NewGuid(),
            MessageType.Text, text, null, DateTimeOffset.UtcNow);
}
