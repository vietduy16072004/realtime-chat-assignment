using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Users.SearchUsers;
using RealtimeChat.Application.Tests.Authentication;

namespace RealtimeChat.Application.Tests.Users;

public sealed class SearchUsersHandlerTests
{
    [Theory]
    [InlineData("x", 20)]
    [InlineData("valid", 0)]
    [InlineData("valid", 51)]
    public async Task RejectsInvalidQueryOrLimit(string query, int limit)
    {
        var handler = new SearchUsersHandler(
            new FakeCurrentUser(true, Guid.NewGuid()), new FakeUserRepository());

        await Assert.ThrowsAsync<ValidationException>(() => handler.HandleAsync(
            new SearchUsersQuery(query, limit), CancellationToken.None));
    }

    [Fact]
    public async Task ExcludesCurrentAndDisabledUsersAndReturnsSafeFields()
    {
        var current = AuthenticationTestData.CreateUser(email: "current@example.test", username: "team-current");
        var active = AuthenticationTestData.CreateUser(email: "active@example.test", username: "team-active");
        var disabled = AuthenticationTestData.CreateUser(email: "disabled@example.test", username: "team-disabled");
        disabled.Disable(DateTimeOffset.UtcNow);
        var users = new FakeUserRepository();
        users.Users.AddRange([current, active, disabled]);

        var results = await new SearchUsersHandler(new FakeCurrentUser(true, current.Id), users)
            .HandleAsync(new SearchUsersQuery(" team "), CancellationToken.None);

        var result = Assert.Single(results);
        Assert.Equal(active.Id, result.Id);
        Assert.Equal(active.Username, result.Username);
        Assert.Equal(active.Email, result.Email);
    }
}
