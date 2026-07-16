using System.Reflection;
using Microsoft.AspNetCore.Authorization;
using Microsoft.Extensions.Configuration;
using RealtimeChat.Api.Authentication;
using RealtimeChat.Api.Controllers;
using RealtimeChat.Application.Abstractions.Persistence;
using RealtimeChat.Contracts.Integration;

namespace RealtimeChat.IntegrationTests.Integration;

public sealed class IntegrationAuthenticationTests
{
    [Fact]
    public void MissingConfigurationSafelyDisablesIntegrationAuthentication()
    {
        var validator = CreateValidator(null);
        Assert.False(validator.IsConfigured);
        Assert.False(validator.IsValid(null));
        Assert.False(validator.IsValid("anything"));
    }

    [Fact]
    public void ValidKeyMatchesAndInvalidKeyFailsWithoutPlaintextComparisonContract()
    {
        var validator = CreateValidator("configured-in-test-only");
        Assert.True(validator.IsConfigured);
        Assert.True(validator.IsValid("configured-in-test-only"));
        Assert.False(validator.IsValid("configured-in-test-onlx"));
        Assert.False(validator.IsValid(string.Empty));
    }

    [Fact]
    public void IntegrationAndUserSchemesAreIsolatedByAuthorizationMetadata()
    {
        var integration = Assert.Single(typeof(IntegrationController)
            .GetCustomAttributes<AuthorizeAttribute>());
        Assert.Equal(IntegrationAuthenticationDefaults.Scheme, integration.AuthenticationSchemes);

        var me = typeof(AuthController).GetMethod("Me");
        Assert.NotNull(me);
        var userAuthorize = Assert.Single(me.GetCustomAttributes<AuthorizeAttribute>());
        Assert.True(string.IsNullOrEmpty(userAuthorize.AuthenticationSchemes));
        Assert.NotEqual(IntegrationAuthenticationDefaults.Scheme, userAuthorize.AuthenticationSchemes);
    }

    [Fact]
    public void IntegrationKeyIsHeaderOnlyAndCentralized()
    {
        Assert.Equal("X-Integration-Key", IntegrationAuthenticationDefaults.HeaderName);
        Assert.Equal("Integration:ApiKey", IntegrationAuthenticationDefaults.ConfigurationKey);
        Assert.DoesNotContain("query", IntegrationAuthenticationDefaults.HeaderName, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void IntegrationContractsAndRepositoryDoNotExposePersistenceInternals()
    {
        var forbidden = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
        {
            "DirectKey", "ObjectKey", "Sha256", "NormalizedEmail", "NormalizedUsername",
            "PasswordHash", "TokenHash", "RefreshToken", "ConnectionString",
        };
        var properties = typeof(IntegrationConversationSummaryResponse).Assembly.GetExportedTypes()
            .Where(x => x.Namespace == "RealtimeChat.Contracts.Integration")
            .SelectMany(x => x.GetProperties());
        Assert.DoesNotContain(properties, x => forbidden.Contains(x.Name));
        Assert.DoesNotContain(typeof(IIntegrationRepository).GetMethods(), method =>
            typeof(IQueryable).IsAssignableFrom(method.ReturnType));
    }

    private static IntegrationApiKeyValidator CreateValidator(string? key)
    {
        var values = new Dictionary<string, string?>();
        if (key is not null) values[IntegrationAuthenticationDefaults.ConfigurationKey] = key;
        return new(new ConfigurationBuilder().AddInMemoryCollection(values).Build());
    }
}
