using Microsoft.AspNetCore.Identity;
using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Domain.Identity;
using ApplicationPasswordVerificationResult =
    RealtimeChat.Application.Abstractions.Authentication.PasswordVerificationResult;
using IdentityPasswordVerificationResult = Microsoft.AspNetCore.Identity.PasswordVerificationResult;

namespace RealtimeChat.Infrastructure.Authentication;

public sealed class IdentityPasswordHashingService : IPasswordHashingService
{
    private readonly PasswordHasher<User> _passwordHasher = new();

    public string HashPassword(User user, string password) =>
        _passwordHasher.HashPassword(user, password);

    public ApplicationPasswordVerificationResult VerifyPassword(
        User user,
        string passwordHash,
        string providedPassword) =>
        _passwordHasher.VerifyHashedPassword(user, passwordHash, providedPassword) switch
        {
            IdentityPasswordVerificationResult.Success =>
                ApplicationPasswordVerificationResult.Success,
            IdentityPasswordVerificationResult.SuccessRehashNeeded =>
                ApplicationPasswordVerificationResult.SuccessRehashNeeded,
            _ => ApplicationPasswordVerificationResult.Failed,
        };
}
