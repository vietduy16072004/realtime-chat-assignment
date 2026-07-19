using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using RealtimeChat.Api.Controllers;
using RealtimeChat.Contracts.AiImages;

namespace RealtimeChat.IntegrationTests.Ai;

public sealed class AiImagesControllerContractTests
{
    [Fact]
    public void StatusEndpointUsesNormalAuthenticationAndExposesNoSecretProperties()
    {
        var authorization = Assert.Single(typeof(AiImagesController)
            .GetCustomAttributes<AuthorizeAttribute>());
        Assert.True(string.IsNullOrEmpty(authorization.AuthenticationSchemes));
        var status = typeof(AiImagesController).GetMethod("Status");
        Assert.NotNull(status);

        var names = typeof(AiImageStatusResponse).GetProperties().Select(x => x.Name).ToArray();
        Assert.DoesNotContain(names, name => name.Contains("Key", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(names, name => name.Contains("Authorization", StringComparison.OrdinalIgnoreCase));
        Assert.DoesNotContain(names, name => name.Contains("Billing", StringComparison.OrdinalIgnoreCase));
    }
}
