using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Authentication.GetCurrentUser;

namespace RealtimeChat.Application.Tests.Authentication;

public sealed class GetCurrentUserHandlerTests
{
    [Fact]
    public async Task AuthenticatedUserIsReturnedWithoutPrivateFields()
    {
        var users = new FakeUserRepository();
        var user = AuthenticationTestData.CreateUser();
        users.Users.Add(user);

        var result = await new GetCurrentUserHandler(
            new FakeCurrentUser(true, user.Id), users).HandleAsync(CancellationToken.None);

        Assert.Equal(user.Id, result.Id);
        Assert.Equal(user.Email, result.Email);
        Assert.Equal(user.Username, result.Username);
    }

    [Fact]
    public async Task MissingCurrentUserReturnsNotFound()
    {
        await Assert.ThrowsAsync<NotFoundException>(() =>
            new GetCurrentUserHandler(
                new FakeCurrentUser(true, Guid.NewGuid()),
                new FakeUserRepository()).HandleAsync(CancellationToken.None));
    }
}
