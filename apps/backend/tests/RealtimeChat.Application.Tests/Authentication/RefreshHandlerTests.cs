using RealtimeChat.Application.Common.Exceptions;
using RealtimeChat.Application.Features.Authentication.Refresh;
using RealtimeChat.Domain.Identity;
using ApplicationAuthenticationException =
    RealtimeChat.Application.Common.Exceptions.AuthenticationException;

namespace RealtimeChat.Application.Tests.Authentication;

public sealed class RefreshHandlerTests
{
    [Fact]
    public async Task ActiveTokenIsRotatedAndRawTokenIsNotStored()
    {
        var users = new FakeUserRepository();
        var user = AuthenticationTestData.CreateUser();
        users.Users.Add(user);
        var service = new FakeRefreshTokenService();
        var tokens = new FakeRefreshTokenRepository();
        var old = new RefreshToken(
            Guid.NewGuid(), user.Id, service.Hash("old-raw"), DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(1));
        tokens.Tokens.Add(old);
        var unitOfWork = new FakeUnitOfWork();

        var result = await CreateHandler(users, tokens, unitOfWork, service).HandleAsync(
            new RefreshCommand("old-raw"), CancellationToken.None);

        Assert.True(old.IsRevoked);
        Assert.Equal(2, tokens.Tokens.Count);
        var replacement = tokens.Tokens[1];
        Assert.Equal(replacement.Id, old.ReplacedByTokenId);
        Assert.NotEqual(result.RefreshToken, replacement.TokenHash);
        Assert.Equal(service.Hash(result.RefreshToken), replacement.TokenHash);
        Assert.Equal(1, unitOfWork.SaveCount);
    }

    [Fact]
    public async Task ExpiredTokenIsRejected()
    {
        var users = new FakeUserRepository();
        var user = AuthenticationTestData.CreateUser();
        users.Users.Add(user);
        var service = new FakeRefreshTokenService();
        var tokens = new FakeRefreshTokenRepository();
        tokens.Tokens.Add(new RefreshToken(
            Guid.NewGuid(), user.Id, service.Hash("expired"),
            DateTimeOffset.UtcNow.AddDays(-2), DateTimeOffset.UtcNow.AddDays(-1)));

        await Assert.ThrowsAsync<ApplicationAuthenticationException>(() =>
            CreateHandler(users, tokens, refreshTokenService: service).HandleAsync(
                new RefreshCommand("expired"), CancellationToken.None));
    }

    [Fact]
    public async Task RevokedTokenIsRejected()
    {
        var users = new FakeUserRepository();
        var user = AuthenticationTestData.CreateUser();
        users.Users.Add(user);
        var service = new FakeRefreshTokenService();
        var tokens = new FakeRefreshTokenRepository();
        var token = new RefreshToken(
            Guid.NewGuid(), user.Id, service.Hash("revoked"), DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(1));
        token.Revoke(DateTimeOffset.UtcNow);
        tokens.Tokens.Add(token);

        await Assert.ThrowsAsync<ApplicationAuthenticationException>(() =>
            CreateHandler(users, tokens, refreshTokenService: service).HandleAsync(
                new RefreshCommand("revoked"), CancellationToken.None));
    }

    private static RefreshHandler CreateHandler(
        FakeUserRepository users,
        FakeRefreshTokenRepository tokens,
        FakeUnitOfWork? unitOfWork = null,
        FakeRefreshTokenService? refreshTokenService = null) =>
        new(
            users,
            tokens,
            unitOfWork ?? new FakeUnitOfWork(),
            new FakeTokenService(),
            refreshTokenService ?? new FakeRefreshTokenService());
}
