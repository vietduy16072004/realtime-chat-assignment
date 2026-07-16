using RealtimeChat.Domain.Common;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Domain.Tests.Identity;

public sealed class UserTests
{
    [Fact]
    public void ConstructorTrimsAndNormalizesEmailAndUsername()
    {
        var user = new User(Guid.NewGuid(), "  person@example.com ", "  chatUser ", "hash", DateTimeOffset.UtcNow);

        Assert.Equal("person@example.com", user.Email);
        Assert.Equal("PERSON@EXAMPLE.COM", user.NormalizedEmail);
        Assert.Equal("chatUser", user.Username);
        Assert.Equal("CHATUSER", user.NormalizedUsername);
    }

    [Fact]
    public void ConstructorRejectsEmptyEmail()
    {
        Assert.Throws<DomainException>(() =>
            new User(Guid.NewGuid(), "  ", "chatUser", "hash", DateTimeOffset.UtcNow));
    }
}
