using RealtimeChat.Domain.Common;

namespace RealtimeChat.Domain.Identity;

public sealed class RefreshToken
{
    private RefreshToken() { }

    public RefreshToken(Guid id, Guid userId, string tokenHash, DateTimeOffset createdAt, DateTimeOffset expiresAt)
    {
        if (id == Guid.Empty || userId == Guid.Empty)
            throw new DomainException("Refresh token and user ids are required.");
        if (string.IsNullOrWhiteSpace(tokenHash)) throw new DomainException("Token hash is required.");
        if (expiresAt <= createdAt) throw new DomainException("Refresh token expiry must be after creation.");

        Id = id;
        UserId = userId;
        TokenHash = tokenHash.Trim();
        CreatedAt = createdAt.ToUniversalTime();
        ExpiresAt = expiresAt.ToUniversalTime();
    }

    public Guid Id { get; private set; }
    public Guid UserId { get; private set; }
    public string TokenHash { get; private set; } = string.Empty;
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset ExpiresAt { get; private set; }
    public DateTimeOffset? RevokedAt { get; private set; }
    public Guid? ReplacedByTokenId { get; private set; }
    public bool IsExpired => ExpiresAt <= DateTimeOffset.UtcNow;
    public bool IsRevoked => RevokedAt.HasValue;
    public bool IsActive => !IsExpired && !IsRevoked;

    public void Revoke(DateTimeOffset revokedAt, Guid? replacedByTokenId = null)
    {
        if (IsRevoked) return;
        if (revokedAt < CreatedAt) throw new DomainException("Revocation cannot predate token creation.");
        if (replacedByTokenId == Id) throw new DomainException("A refresh token cannot replace itself.");

        RevokedAt = revokedAt.ToUniversalTime();
        ReplacedByTokenId = replacedByTokenId;
    }
}
