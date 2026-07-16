using RealtimeChat.Application.Abstractions.Authentication;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Contracts.Authentication;

namespace RealtimeChat.Application.Features.Authentication.GetCurrentUser;

public sealed class GetCurrentUserHandler(ICurrentUser currentUser, IUserRepository users)
{
    public async Task<UserResponse> HandleAsync(CancellationToken cancellationToken)
    {
        if (!currentUser.IsAuthenticated || currentUser.UserId is null)
            throw new AuthenticationException("Authentication is required.");

        var user = await users.GetByIdAsync(currentUser.UserId.Value, cancellationToken);
        if (user is null) throw new NotFoundException("User was not found.");

        return AuthenticationResponseFactory.ToUserResponse(user);
    }
}
