using RealtimeChat.Domain.Common;

namespace RealtimeChat.Domain.Identity;

public sealed class User
{
    private User() { }

    public User(Guid id, string email, string username, string passwordHash, DateTimeOffset createdAt)
    {
        if (id == Guid.Empty) throw new DomainException("User id is required.");

        Email = NormalizeRequired(email, "Email");
        Username = NormalizeRequired(username, "Username");
        PasswordHash = NormalizeRequired(passwordHash, "Password hash");
        Id = id;
        NormalizedEmail = Email.ToUpperInvariant();
        NormalizedUsername = Username.ToUpperInvariant();
        Status = UserStatus.Active;
        CreatedAt = createdAt.ToUniversalTime();
        UpdatedAt = CreatedAt;
    }

    public Guid Id { get; private set; }
    public string Email { get; private set; } = string.Empty;
    public string NormalizedEmail { get; private set; } = string.Empty;
    public string Username { get; private set; } = string.Empty;
    public string NormalizedUsername { get; private set; } = string.Empty;
    public string PasswordHash { get; private set; } = string.Empty;
    public UserStatus Status { get; private set; }
    public DateTimeOffset CreatedAt { get; private set; }
    public DateTimeOffset UpdatedAt { get; private set; }

    public void UpdatePasswordHash(string passwordHash, DateTimeOffset updatedAt)
    {
        PasswordHash = NormalizeRequired(passwordHash, "Password hash");
        UpdatedAt = updatedAt.ToUniversalTime();
    }

    public void Disable(DateTimeOffset updatedAt)
    {
        Status = UserStatus.Disabled;
        UpdatedAt = updatedAt.ToUniversalTime();
    }

    private static string NormalizeRequired(string? value, string fieldName)
    {
        var normalized = value?.Trim();
        if (string.IsNullOrWhiteSpace(normalized))
        {
            throw new DomainException($"{fieldName} is required.");
        }

        return normalized;
    }
}
