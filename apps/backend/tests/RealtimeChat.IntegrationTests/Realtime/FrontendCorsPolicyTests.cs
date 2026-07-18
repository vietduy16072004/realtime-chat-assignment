using Microsoft.AspNetCore.Cors.Infrastructure;
using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Primitives;
using RealtimeChat.Api.Configuration;

namespace RealtimeChat.IntegrationTests.Realtime;

public sealed class FrontendCorsPolicyTests
{
    [Fact]
    public async Task SignalRNegotiatePreflightAllowsRequestedWithHeader()
    {
        const string frontendOrigin = "http://localhost:4200";
        var configuration = new ConfigurationBuilder()
            .AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Cors:AllowedOrigins:0"] = frontendOrigin,
            })
            .Build();
        var services = new ServiceCollection();
        services.AddLogging();
        services.AddFrontendCors(configuration);
        await using var provider = services.BuildServiceProvider();
        var context = new DefaultHttpContext { RequestServices = provider };
        context.Request.Method = HttpMethods.Options;
        context.Request.Headers.Origin = frontendOrigin;
        context.Request.Headers.AccessControlRequestMethod = HttpMethods.Post;
        context.Request.Headers.AccessControlRequestHeaders =
            new StringValues(
                "authorization,content-type,x-requested-with,x-signalr-user-agent");

        var policyProvider = provider.GetRequiredService<ICorsPolicyProvider>();
        var corsService = provider.GetRequiredService<ICorsService>();
        var policy = await policyProvider.GetPolicyAsync(context, CorsPolicyNames.Frontend);

        Assert.NotNull(policy);
        var result = corsService.EvaluatePolicy(context, policy);

        Assert.True(result.IsPreflightRequest);
        Assert.Equal(frontendOrigin, result.AllowedOrigin);
        Assert.Contains(result.AllowedHeaders,
            header => string.Equals(header, "X-Requested-With", StringComparison.OrdinalIgnoreCase));
        Assert.Contains(result.AllowedHeaders,
            header => string.Equals(header, "X-SignalR-User-Agent", StringComparison.OrdinalIgnoreCase));
    }
}
