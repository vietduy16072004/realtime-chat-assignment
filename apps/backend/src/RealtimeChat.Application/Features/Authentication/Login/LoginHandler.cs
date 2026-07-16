using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Authentication;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Features.Authentication.Login;

public sealed class LoginHandler(
    IUserRepository users,
    IRefreshTokenRepository refreshTokens,
    IUnitOfWork unitOfWork,
    IPasswordHashingService passwordHashing,
    ITokenService tokenService,
    IRefreshTokenService refreshTokenService)
{
    public async Task<AuthTokenResponse> HandleAsync(LoginCommand command, CancellationToken cancellationToken)
    {
        var login = AuthenticationRules.RequireTrimmed(command.Login, "Login");
        if (string.IsNullOrEmpty(command.Password))
            throw new AuthenticationException(AuthenticationRules.InvalidCredentialsMessage);

        var user = await users.GetByLoginAsync(AuthenticationRules.Normalize(login), cancellationToken);
        if (user is null)
            throw new AuthenticationException(AuthenticationRules.InvalidCredentialsMessage);
        if (user.Status == UserStatus.Disabled)
            throw new ForbiddenException("User account is disabled.");

        var verification = passwordHashing.VerifyPassword(user, user.PasswordHash, command.Password);
        if (verification == PasswordVerificationResult.Failed)
            throw new AuthenticationException(AuthenticationRules.InvalidCredentialsMessage);

        var now = DateTimeOffset.UtcNow;
        if (verification == PasswordVerificationResult.SuccessRehashNeeded)
            user.UpdatePasswordHash(passwordHashing.HashPassword(user, command.Password), now);

        var generatedRefreshToken = refreshTokenService.Generate();
        var refreshExpiresAt = now.Add(refreshTokenService.Lifetime);
        await refreshTokens.AddAsync(
            new RefreshToken(Guid.NewGuid(), user.Id, generatedRefreshToken.TokenHash, now, refreshExpiresAt),
            cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return AuthenticationResponseFactory.Create(
            user, tokenService.CreateAccessToken(user), generatedRefreshToken, refreshExpiresAt);
    }
}
