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

    public async Task AddAsync(User user, CancellationToken cancellationToken) =>
        await dbContext.Users.AddAsync(user, cancellationToken);
}
