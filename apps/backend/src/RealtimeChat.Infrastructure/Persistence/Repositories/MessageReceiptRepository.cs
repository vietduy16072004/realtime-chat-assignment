using Microsoft.EntityFrameworkCore;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Infrastructure.Persistence.Repositories;

public sealed class MessageReceiptRepository(RealtimeChatDbContext dbContext) : IMessageReceiptRepository
{
    public Task<MessageReceipt?> GetTrackedAsync(
        Guid messageId,
        Guid userId,
        CancellationToken cancellationToken) =>
        dbContext.MessageReceipts.SingleOrDefaultAsync(
            x => x.MessageId == messageId && x.UserId == userId,
            cancellationToken);

    public async Task AddAsync(MessageReceipt receipt, CancellationToken cancellationToken) =>
        await dbContext.MessageReceipts.AddAsync(receipt, cancellationToken);
}
