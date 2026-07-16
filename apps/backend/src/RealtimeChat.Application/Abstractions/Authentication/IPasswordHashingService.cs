using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Abstractions.Authentication;

public interface IPasswordHashingService
{
    string HashPassword(User user, string password);
    PasswordVerificationResult VerifyPassword(User user, string passwordHash, string providedPassword);
}
