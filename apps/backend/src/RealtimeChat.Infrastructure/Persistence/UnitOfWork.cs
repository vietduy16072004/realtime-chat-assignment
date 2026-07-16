using RealtimeChat.Application.Abstractions.Persistence;

namespace RealtimeChat.Infrastructure.Persistence;

public sealed class UnitOfWork(RealtimeChatDbContext dbContext) : IUnitOfWork
{
    public Task<int> SaveChangesAsync(CancellationToken cancellationToken) =>
        dbContext.SaveChangesAsync(cancellationToken);
}
