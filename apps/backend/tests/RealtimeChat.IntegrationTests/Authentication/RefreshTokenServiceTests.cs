using RealtimeChat.Infrastructure.Authentication;

namespace RealtimeChat.IntegrationTests.Authentication;

public sealed class RefreshTokenServiceTests
{
    [Fact]
    public void GenerateProducesDistinctRawTokensAndStoresOnlyHashes()
    {
        var service = new RefreshTokenService(TestJwtOptions.Create());

        var first = service.Generate();
        var second = service.Generate();

        Assert.NotEqual(first.RawToken, second.RawToken);
        Assert.NotEqual(first.RawToken, first.TokenHash);
        Assert.Equal(service.Hash(first.RawToken), first.TokenHash);
    }

    [Fact]
    public void SameRawTokenProducesSameSha256Hash()
    {
        var service = new RefreshTokenService(TestJwtOptions.Create());

        Assert.Equal(service.Hash("same-raw-token"), service.Hash("same-raw-token"));
    }
}
