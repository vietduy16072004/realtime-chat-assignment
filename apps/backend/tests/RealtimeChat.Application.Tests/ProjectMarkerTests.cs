namespace RealtimeChat.Application.Tests;

public sealed class ProjectMarkerTests
{
    [Fact]
    public void ApplicationAndDomainAssembliesAreAvailable()
    {
        Assert.Equal("RealtimeChat.Application", typeof(Application.ProjectMarker).Assembly.GetName().Name);
        Assert.Equal("RealtimeChat.Domain", typeof(Domain.ProjectMarker).Assembly.GetName().Name);
    }
}
