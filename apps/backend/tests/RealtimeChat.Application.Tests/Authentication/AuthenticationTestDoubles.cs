using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Tests.Authentication;

internal sealed class FakeUserRepository : IUserRepository
{
    public List<User> Users { get; } = [];

    public Task<bool> EmailExistsAsync(string normalizedEmail, CancellationToken cancellationToken) =>
        Task.FromResult(Users.Any(x => x.NormalizedEmail == normalizedEmail));

    public Task<bool> UsernameExistsAsync(string normalizedUsername, CancellationToken cancellationToken) =>
        Task.FromResult(Users.Any(x => x.NormalizedUsername == normalizedUsername));

    public Task<User?> GetByLoginAsync(string normalizedLogin, CancellationToken cancellationToken) =>
        Task.FromResult(Users.SingleOrDefault(
            x => x.NormalizedEmail == normalizedLogin || x.NormalizedUsername == normalizedLogin));

    public Task<User?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
        Task.FromResult(Users.SingleOrDefault(x => x.Id == id));

    public Task<IReadOnlyList<User>> GetActiveByIdsAsync(
        IReadOnlyCollection<Guid> ids,
        CancellationToken cancellationToken) =>
        Task.FromResult<IReadOnlyList<User>>(Users
            .Where(x => ids.Contains(x.Id) && x.Status == UserStatus.Active)
            .ToArray());

    public Task<IReadOnlyList<User>> SearchActiveAsync(
        string query,
        Guid excludedUserId,
        int limit,
        CancellationToken cancellationToken)
    {
        var normalizedQuery = query.Trim();
        return Task.FromResult<IReadOnlyList<User>>(Users
            .Where(x => x.Id != excludedUserId && x.Status == UserStatus.Active)
            .Where(x => x.Username.Contains(normalizedQuery, StringComparison.OrdinalIgnoreCase)
                || x.Email.Equals(normalizedQuery, StringComparison.OrdinalIgnoreCase))
            .OrderBy(x => x.NormalizedUsername, StringComparer.Ordinal)
            .ThenBy(x => x.Id)
            .Take(limit)
            .ToArray());
    }

    public Task AddAsync(User user, CancellationToken cancellationToken)
    {
        Users.Add(user);
        return Task.CompletedTask;
    }
}

internal sealed class FakeRefreshTokenRepository : IRefreshTokenRepository
{
    public List<RefreshToken> Tokens { get; } = [];

    public Task<RefreshToken?> GetByHashAsync(string tokenHash, CancellationToken cancellationToken) =>
        Task.FromResult(Tokens.SingleOrDefault(x => x.TokenHash == tokenHash));

    public Task AddAsync(RefreshToken token, CancellationToken cancellationToken)
    {
        Tokens.Add(token);
        return Task.CompletedTask;
    }
}

internal sealed class FakeUnitOfWork : IUnitOfWork
{
    public int SaveCount { get; private set; }
    public Exception? ExceptionToThrow { get; set; }

    public Task<int> SaveChangesAsync(CancellationToken cancellationToken)
    {
        SaveCount++;
        if (ExceptionToThrow is not null)
        {
            var exception = ExceptionToThrow;
            ExceptionToThrow = null;
            throw exception;
        }
        return Task.FromResult(1);
    }
}

internal sealed class FakePasswordHashingService : IPasswordHashingService
{
    public PasswordVerificationResult? ForcedVerificationResult { get; set; }

    public string HashPassword(User user, string password) => $"hashed::{password}";

    public PasswordVerificationResult VerifyPassword(
        User user,
        string passwordHash,
        string providedPassword) =>
        ForcedVerificationResult ?? (passwordHash == HashPassword(user, providedPassword)
            ? PasswordVerificationResult.Success
            : PasswordVerificationResult.Failed);
}

internal sealed class FakeTokenService : ITokenService
{
    public AccessTokenResult CreateAccessToken(User user) =>
        new("access-token", DateTimeOffset.UtcNow.AddMinutes(15));
}

internal sealed class FakeRefreshTokenService : IRefreshTokenService
{
    private int _counter;

    public TimeSpan Lifetime => TimeSpan.FromDays(7);

    public GeneratedRefreshToken Generate()
    {
        _counter++;
        var raw = $"raw-token-{_counter}";
        return new GeneratedRefreshToken(raw, Hash(raw));
    }

    public string Hash(string rawToken) => $"hash::{rawToken}";
}

internal sealed class FakeCurrentUser(bool isAuthenticated, Guid? userId) : ICurrentUser
{
    public bool IsAuthenticated { get; } = isAuthenticated;
    public Guid? UserId { get; } = userId;
}

internal static class AuthenticationTestData
{
    public static User CreateUser(string password = "ValidPass1", string email = "user@example.test", string username = "chat-user")
    {
        var user = new User(Guid.NewGuid(), email, username, "pending", DateTimeOffset.UtcNow);
        user.UpdatePasswordHash($"hashed::{password}", DateTimeOffset.UtcNow);
        return user;
    }
}
