using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Users;

namespace RealtimeChat.Application.Features.Users.SearchUsers;

public sealed class SearchUsersHandler(ICurrentUser currentUser, IUserRepository users)
{
    public async Task<IReadOnlyList<UserSearchResultResponse>> HandleAsync(
        SearchUsersQuery query,
        CancellationToken cancellationToken)
    {
        if (!currentUser.IsAuthenticated || currentUser.UserId is null)
            throw new AuthenticationException("Authentication is required.");

        var value = query.Query?.Trim() ?? string.Empty;
        if (value.Length is < 2 or > 100)
            throw new ValidationException("Search query must contain between 2 and 100 characters.");
        if (query.Limit is < 1 or > 50)
            throw new ValidationException("Search limit must be between 1 and 50.");

        var results = await users.SearchActiveAsync(value, currentUser.UserId.Value, query.Limit, cancellationToken);
        return results.Select(x => new UserSearchResultResponse(x.Id, x.Username, x.Email)).ToArray();
    }
}
