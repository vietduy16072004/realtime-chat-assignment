using RealtimeChat.Domain.Chat;

namespace RealtimeChat.Application.Abstractions.Persistence;

public interface IMessageReceiptRepository
{
    Task<MessageReceipt?> GetTrackedAsync(Guid messageId, Guid userId, CancellationToken cancellationToken);
    Task AddAsync(MessageReceipt receipt, CancellationToken cancellationToken);
}
