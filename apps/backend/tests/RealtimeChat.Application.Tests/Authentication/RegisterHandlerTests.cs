using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Authentication.Register;

namespace RealtimeChat.Application.Tests.Authentication;

public sealed class RegisterHandlerTests
{
    [Fact]
    public async Task ValidRegistrationCreatesUserTokensAndHashesPassword()
    {
        var users = new FakeUserRepository();
        var tokens = new FakeRefreshTokenRepository();
        var unitOfWork = new FakeUnitOfWork();
        var handler = CreateHandler(users, tokens, unitOfWork);

        var result = await handler.HandleAsync(
            new RegisterCommand(" person@example.test ", " NewUser ", "ValidPass1"),
            CancellationToken.None);

        var user = Assert.Single(users.Users);
        Assert.Equal("PERSON@EXAMPLE.TEST", user.NormalizedEmail);
        Assert.Equal("NEWUSER", user.NormalizedUsername);
        Assert.NotEqual("ValidPass1", user.PasswordHash);
        Assert.StartsWith("hashed::", user.PasswordHash);
        Assert.Single(tokens.Tokens);
        Assert.NotEqual(result.RefreshToken, tokens.Tokens[0].TokenHash);
        Assert.Equal(1, unitOfWork.SaveCount);
    }

    [Fact]
    public async Task DuplicateEmailReturnsConflict()
    {
        var users = new FakeUserRepository();
        users.Users.Add(AuthenticationTestData.CreateUser(email: "person@example.test"));

        await Assert.ThrowsAsync<ConflictException>(() =>
            CreateHandler(users).HandleAsync(
                new RegisterCommand("PERSON@example.test", "another", "ValidPass1"),
                CancellationToken.None));
    }

    [Fact]
    public async Task DuplicateUsernameReturnsConflict()
    {
        var users = new FakeUserRepository();
        users.Users.Add(AuthenticationTestData.CreateUser(username: "existing"));

        await Assert.ThrowsAsync<ConflictException>(() =>
            CreateHandler(users).HandleAsync(
                new RegisterCommand("other@example.test", "EXISTING", "ValidPass1"),
                CancellationToken.None));
    }

    [Theory]
    [InlineData("short")]
    [InlineData("alllowercase1")]
    [InlineData("ALLUPPERCASE1")]
    [InlineData("NoNumberHere")]
    public async Task WeakPasswordIsRejected(string password)
    {
        await Assert.ThrowsAsync<ValidationException>(() =>
            CreateHandler(new FakeUserRepository()).HandleAsync(
                new RegisterCommand("person@example.test", "person", password),
                CancellationToken.None));
    }

    private static RegisterHandler CreateHandler(
        FakeUserRepository users,
        FakeRefreshTokenRepository? tokens = null,
        FakeUnitOfWork? unitOfWork = null) =>
        new(
            users,
            tokens ?? new FakeRefreshTokenRepository(),
            unitOfWork ?? new FakeUnitOfWork(),
            new FakePasswordHashingService(),
            new FakeTokenService(),
            new FakeRefreshTokenService());
}
