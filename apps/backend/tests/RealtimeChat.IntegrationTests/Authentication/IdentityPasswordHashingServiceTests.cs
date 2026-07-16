using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Domain.Identity;
using RealtimeChat.Infrastructure.Authentication;

namespace RealtimeChat.IntegrationTests.Authentication;

public sealed class IdentityPasswordHashingServiceTests
{
    [Fact]
    public void HashAndVerifyUseAspNetCorePasswordHasher()
    {
        var user = new User(Guid.NewGuid(), "user@example.test", "chat-user", "pending", DateTimeOffset.UtcNow);
        var service = new IdentityPasswordHashingService();

        var hash = service.HashPassword(user, "ValidPass1");

        Assert.NotEqual("ValidPass1", hash);
        Assert.NotEqual(PasswordVerificationResult.Failed, service.VerifyPassword(user, hash, "ValidPass1"));
    }
}
