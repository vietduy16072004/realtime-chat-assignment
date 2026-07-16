using RealtimeChat.Application.Features.Authentication.Logout;
using RealtimeChat.Domain.Identity;

namespace RealtimeChat.Application.Tests.Authentication;

public sealed class LogoutHandlerTests
{
    [Fact]
    public async Task ActiveTokenIsRevoked()
    {
        var service = new FakeRefreshTokenService();
        var repository = new FakeRefreshTokenRepository();
        var token = new RefreshToken(
            Guid.NewGuid(), Guid.NewGuid(), service.Hash("active"),
            DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(1));
        repository.Tokens.Add(token);
        var unitOfWork = new FakeUnitOfWork();

        await new LogoutHandler(repository, unitOfWork, service).HandleAsync(
            new LogoutCommand("active"), CancellationToken.None);

        Assert.True(token.IsRevoked);
        Assert.Equal(1, unitOfWork.SaveCount);
    }

    [Fact]
    public async Task MissingTokenSucceedsWithoutSaving()
    {
        var service = new FakeRefreshTokenService();
        var unitOfWork = new FakeUnitOfWork();

        await new LogoutHandler(new FakeRefreshTokenRepository(), unitOfWork, service).HandleAsync(
            new LogoutCommand("missing"), CancellationToken.None);

        Assert.Equal(0, unitOfWork.SaveCount);
    }

    [Fact]
    public async Task AlreadyRevokedTokenSucceedsWithoutSaving()
    {
        var service = new FakeRefreshTokenService();
        var repository = new FakeRefreshTokenRepository();
        var token = new RefreshToken(
            Guid.NewGuid(), Guid.NewGuid(), service.Hash("revoked"),
            DateTimeOffset.UtcNow, DateTimeOffset.UtcNow.AddDays(1));
        token.Revoke(DateTimeOffset.UtcNow);
        repository.Tokens.Add(token);
        var unitOfWork = new FakeUnitOfWork();

        await new LogoutHandler(repository, unitOfWork, service).HandleAsync(
            new LogoutCommand("revoked"), CancellationToken.None);

        Assert.Equal(0, unitOfWork.SaveCount);
    }
}
