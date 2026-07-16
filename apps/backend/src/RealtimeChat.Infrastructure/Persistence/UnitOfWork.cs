using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using Microsoft.EntityFrameworkCore;
using Npgsql;

namespace RealtimeChat.Infrastructure.Persistence;

public sealed class UnitOfWork(RealtimeChatDbContext dbContext) : IUnitOfWork
{
    public async Task<int> SaveChangesAsync(CancellationToken cancellationToken)
    {
        try
        {
            return await dbContext.SaveChangesAsync(cancellationToken);
        }
        catch (DbUpdateException exception)
            when (exception.InnerException is PostgresException
            {
                SqlState: PostgresErrorCodes.UniqueViolation,
                ConstraintName: "ux_conversations_direct_key",
            })
        {
            foreach (var entry in dbContext.ChangeTracker.Entries().Where(x => x.State == EntityState.Added))
                entry.State = EntityState.Detached;
            throw new DirectConversationRaceException();
        }
    }
}
