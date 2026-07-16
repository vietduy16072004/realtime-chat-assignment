using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Authentication;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Features.Authentication.Register;

public sealed class RegisterHandler(
    IUserRepository users,
    IRefreshTokenRepository refreshTokens,
    IUnitOfWork unitOfWork,
    IPasswordHashingService passwordHashing,
    ITokenService tokenService,
    IRefreshTokenService refreshTokenService)
{
    private const string PendingPasswordHash = "NOT-PERSISTED-PASSWORD-HASH";

    public async Task<AuthTokenResponse> HandleAsync(
        RegisterCommand command,
        CancellationToken cancellationToken)
    {
        var email = AuthenticationRules.RequireTrimmed(command.Email, "Email");
        var username = AuthenticationRules.RequireTrimmed(command.Username, "Username");
        AuthenticationRules.ValidatePassword(command.Password);

        if (await users.EmailExistsAsync(AuthenticationRules.Normalize(email), cancellationToken))
            throw new ConflictException("Email is already registered.");
        if (await users.UsernameExistsAsync(AuthenticationRules.Normalize(username), cancellationToken))
            throw new ConflictException("Username is already registered.");

        var now = DateTimeOffset.UtcNow;
        var user = new User(Guid.NewGuid(), email, username, PendingPasswordHash, now);
        user.UpdatePasswordHash(passwordHashing.HashPassword(user, command.Password), now);

        var generatedRefreshToken = refreshTokenService.Generate();
        var refreshExpiresAt = now.Add(refreshTokenService.Lifetime);
        var refreshToken = new RefreshToken(
            Guid.NewGuid(), user.Id, generatedRefreshToken.TokenHash, now, refreshExpiresAt);

        await users.AddAsync(user, cancellationToken);
        await refreshTokens.AddAsync(refreshToken, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return AuthenticationResponseFactory.Create(
            user, tokenService.CreateAccessToken(user), generatedRefreshToken, refreshExpiresAt);
    }
}
