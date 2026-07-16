using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;

namespace RealtimeChat.Application.Features.Authentication.Logout;

public sealed class LogoutHandler(
    IRefreshTokenRepository refreshTokens,
    IUnitOfWork unitOfWork,
    IRefreshTokenService refreshTokenService)
{
    public async Task HandleAsync(LogoutCommand command, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(command.RefreshToken)) return;

        var token = await refreshTokens.GetByHashAsync(
            refreshTokenService.Hash(command.RefreshToken.Trim()), cancellationToken);
        if (token is null || !token.IsActive) return;

        token.Revoke(DateTimeOffset.UtcNow);
        await unitOfWork.SaveChangesAsync(cancellationToken);
    }
}
