using Microsoft.EntityFrameworkCore;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Infrastructure.Persistence.Repositories;

public sealed class RefreshTokenRepository(RealtimeChatDbContext dbContext) : IRefreshTokenRepository
{
    public Task<RefreshToken?> GetByHashAsync(string tokenHash, CancellationToken cancellationToken) =>
        dbContext.RefreshTokens.SingleOrDefaultAsync(x => x.TokenHash == tokenHash, cancellationToken);

    public async Task AddAsync(RefreshToken token, CancellationToken cancellationToken) =>
        await dbContext.RefreshTokens.AddAsync(token, cancellationToken);
}
