namespace RealtimeChat.Domain.Tests;

public sealed class ProjectMarkerTests
{
    [Fact]
    public void DomainAssemblyIsAvailable()
    {
        Assert.Equal("RealtimeChat.Domain", typeof(Domain.ProjectMarker).Assembly.GetName().Name);
    }
}
