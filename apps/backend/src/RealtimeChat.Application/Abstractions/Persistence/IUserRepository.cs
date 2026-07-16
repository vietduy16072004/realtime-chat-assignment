using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Abstractions.Persistence;

public interface IUserRepository
{
    Task<bool> EmailExistsAsync(string normalizedEmail, CancellationToken cancellationToken);
    Task<bool> UsernameExistsAsync(string normalizedUsername, CancellationToken cancellationToken);
    Task<User?> GetByLoginAsync(string normalizedLogin, CancellationToken cancellationToken);
    Task<User?> GetByIdAsync(Guid id, CancellationToken cancellationToken);
    Task<IReadOnlyList<User>> GetActiveByIdsAsync(IReadOnlyCollection<Guid> ids, CancellationToken cancellationToken);
    Task<IReadOnlyList<User>> SearchActiveAsync(string query, Guid excludedUserId, int limit, CancellationToken cancellationToken);
    Task AddAsync(User user, CancellationToken cancellationToken);
}
