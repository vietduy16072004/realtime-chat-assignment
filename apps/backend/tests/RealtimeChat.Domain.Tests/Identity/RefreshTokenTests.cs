using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Domain.Tests.Identity;

public sealed class RefreshTokenTests
{
    [Fact]
    public void TokenReportsActiveExpiredAndRevokedStates()
    {
        var now = DateTimeOffset.UtcNow;
        var active = new RefreshToken(Guid.NewGuid(), Guid.NewGuid(), "active-hash", now, now.AddHours(1));
        var expired = new RefreshToken(Guid.NewGuid(), Guid.NewGuid(), "expired-hash", now.AddHours(-2), now.AddHours(-1));

        Assert.True(active.IsActive);
        Assert.False(active.IsExpired);
        Assert.True(expired.IsExpired);
        Assert.False(expired.IsActive);

        var revokedAt = now.AddMinutes(1);
        active.Revoke(revokedAt);
        active.Revoke(revokedAt.AddMinutes(1));

        Assert.True(active.IsRevoked);
        Assert.False(active.IsActive);
        Assert.Equal(revokedAt, active.RevokedAt);
    }
}
