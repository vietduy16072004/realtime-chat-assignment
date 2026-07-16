using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Authentication;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Features.Authentication.Refresh;

public sealed class RefreshHandler(
    IUserRepository users,
    IRefreshTokenRepository refreshTokens,
    IUnitOfWork unitOfWork,
    ITokenService tokenService,
    IRefreshTokenService refreshTokenService)
{
    public async Task<AuthTokenResponse> HandleAsync(RefreshCommand command, CancellationToken cancellationToken)
    {
        var rawToken = AuthenticationRules.RequireTrimmed(command.RefreshToken, "Refresh token");
        var currentToken = await refreshTokens.GetByHashAsync(
            refreshTokenService.Hash(rawToken), cancellationToken);

        if (currentToken is null || !currentToken.IsActive)
            throw new AuthenticationException("Invalid refresh token.");

        var user = await users.GetByIdAsync(currentToken.UserId, cancellationToken);
        if (user is null)
            throw new AuthenticationException("Invalid refresh token.");
        if (user.Status == UserStatus.Disabled)
            throw new ForbiddenException("User account is disabled.");

        var now = DateTimeOffset.UtcNow;
        var generatedRefreshToken = refreshTokenService.Generate();
        var replacementId = Guid.NewGuid();
        var refreshExpiresAt = now.Add(refreshTokenService.Lifetime);
        currentToken.Revoke(now, replacementId);

        await refreshTokens.AddAsync(
            new RefreshToken(
                replacementId, user.Id, generatedRefreshToken.TokenHash, now, refreshExpiresAt),
            cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return AuthenticationResponseFactory.Create(
            user, tokenService.CreateAccessToken(user), generatedRefreshToken, refreshExpiresAt);
    }
}
