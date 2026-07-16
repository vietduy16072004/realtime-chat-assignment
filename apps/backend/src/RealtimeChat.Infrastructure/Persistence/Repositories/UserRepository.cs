using Microsoft.EntityFrameworkCore;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Infrastructure.Persistence.Repositories;

public sealed class UserRepository(RealtimeChatDbContext dbContext) : IUserRepository
{
    public Task<bool> EmailExistsAsync(string normalizedEmail, CancellationToken cancellationToken) =>
        dbContext.Users.AnyAsync(x => x.NormalizedEmail == normalizedEmail, cancellationToken);

    public Task<bool> UsernameExistsAsync(string normalizedUsername, CancellationToken cancellationToken) =>
        dbContext.Users.AnyAsync(x => x.NormalizedUsername == normalizedUsername, cancellationToken);

    public Task<User?> GetByLoginAsync(string normalizedLogin, CancellationToken cancellationToken) =>
        dbContext.Users.SingleOrDefaultAsync(
            x => x.NormalizedEmail == normalizedLogin || x.NormalizedUsername == normalizedLogin,
            cancellationToken);

    public Task<User?> GetByIdAsync(Guid id, CancellationToken cancellationToken) =>
        dbContext.Users.AsNoTracking().SingleOrDefaultAsync(x => x.Id == id, cancellationToken);

    public async Task<IReadOnlyList<User>> GetActiveByIdsAsync(
        IReadOnlyCollection<Guid> ids,
        CancellationToken cancellationToken) =>
        await dbContext.Users.AsNoTracking()
            .Where(x => ids.Contains(x.Id) && x.Status == UserStatus.Active)
            .OrderBy(x => x.Id)
            .ToListAsync(cancellationToken);

    public async Task<IReadOnlyList<User>> SearchActiveAsync(
        string query,
        Guid excludedUserId,
        int limit,
        CancellationToken cancellationToken)
    {
        var normalized = query.ToUpperInvariant();
        return await dbContext.Users.AsNoTracking()
            .Where(x => x.Status == UserStatus.Active && x.Id != excludedUserId)
            .Where(x => x.NormalizedUsername.Contains(normalized) || x.NormalizedEmail == normalized)
            .OrderBy(x => x.NormalizedUsername)
            .ThenBy(x => x.Id)
            .Take(limit)
            .ToListAsync(cancellationToken);
    }

    public async Task AddAsync(User user, CancellationToken cancellationToken) =>
        await dbContext.Users.AddAsync(user, cancellationToken);
}
