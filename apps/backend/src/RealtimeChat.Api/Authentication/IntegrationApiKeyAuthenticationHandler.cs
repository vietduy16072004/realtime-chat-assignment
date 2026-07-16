using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.Options;

namespace RealtimeChat.Api.Authentication;

public sealed class IntegrationApiKeyAuthenticationHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IIntegrationApiKeyValidator validator)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.TryGetValue(IntegrationAuthenticationDefaults.HeaderName, out var values)
            || values.Count != 1
            || !validator.IsValid(values[0]))
            return Task.FromResult(AuthenticateResult.Fail("Integration authentication failed."));

        var identity = new ClaimsIdentity(
            [new Claim(ClaimTypes.NameIdentifier, "integration")],
            IntegrationAuthenticationDefaults.Scheme);
        return Task.FromResult(AuthenticateResult.Success(
            new AuthenticationTicket(
                new ClaimsPrincipal(identity), IntegrationAuthenticationDefaults.Scheme)));
    }
}
