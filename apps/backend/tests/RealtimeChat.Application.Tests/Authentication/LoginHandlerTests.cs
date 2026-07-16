using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Authentication.Login;
using RealtimeChat.Domain.Identity;
using ApplicationAuthenticationException =
    RealtimeChat.Application.Common.Exceptions.AuthenticationException;

namespace RealtimeChat.Application.Tests.Authentication;

public sealed class LoginHandlerTests
{
    [Theory]
    [InlineData("USER@EXAMPLE.TEST")]
    [InlineData("CHAT-USER")]
    public async Task LoginByEmailOrUsernameSucceeds(string login)
    {
        var users = new FakeUserRepository();
        users.Users.Add(AuthenticationTestData.CreateUser());

        var result = await CreateHandler(users).HandleAsync(
            new LoginCommand(login, "ValidPass1"), CancellationToken.None);

        Assert.Equal(users.Users[0].Id, result.User.Id);
    }

    [Fact]
    public async Task WrongPasswordAndMissingUserUseSameError()
    {
        var users = new FakeUserRepository();
        users.Users.Add(AuthenticationTestData.CreateUser());
        var handler = CreateHandler(users);

        var wrong = await Assert.ThrowsAsync<ApplicationAuthenticationException>(() =>
            handler.HandleAsync(new LoginCommand("chat-user", "WrongPass1"), CancellationToken.None));
        var missing = await Assert.ThrowsAsync<ApplicationAuthenticationException>(() =>
            handler.HandleAsync(new LoginCommand("missing", "WrongPass1"), CancellationToken.None));

        Assert.Equal(wrong.Message, missing.Message);
    }

    [Fact]
    public async Task DisabledUserIsBlocked()
    {
        var users = new FakeUserRepository();
        var user = AuthenticationTestData.CreateUser();
        user.Disable(DateTimeOffset.UtcNow);
        users.Users.Add(user);

        await Assert.ThrowsAsync<ForbiddenException>(() =>
            CreateHandler(users).HandleAsync(
                new LoginCommand("chat-user", "ValidPass1"), CancellationToken.None));
    }

    [Fact]
    public async Task RehashNeededUpdatesPasswordBeforeSaving()
    {
        var users = new FakeUserRepository();
        var user = AuthenticationTestData.CreateUser();
        users.Users.Add(user);
        var hashing = new FakePasswordHashingService
        {
            ForcedVerificationResult = RealtimeChat.Application.Abstractions.Authentication.PasswordVerificationResult.SuccessRehashNeeded,
        };
        var unitOfWork = new FakeUnitOfWork();

        await CreateHandler(users, hashing, unitOfWork).HandleAsync(
            new LoginCommand("chat-user", "UpdatedPass1"), CancellationToken.None);

        Assert.Equal("hashed::UpdatedPass1", user.PasswordHash);
        Assert.Equal(1, unitOfWork.SaveCount);
    }

    private static LoginHandler CreateHandler(
        FakeUserRepository users,
        FakePasswordHashingService? hashing = null,
        FakeUnitOfWork? unitOfWork = null) =>
        new(
            users,
            new FakeRefreshTokenRepository(),
            unitOfWork ?? new FakeUnitOfWork(),
            hashing ?? new FakePasswordHashingService(),
            new FakeTokenService(),
            new FakeRefreshTokenService());
}
