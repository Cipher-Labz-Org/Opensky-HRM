using Microsoft.Extensions.Logging;
using OpenSkyHRM.Application.Interfaces;

namespace OpenSkyHRM.Application.Jobs;

/// <summary>
/// Recurring job that applies scheduled Employee Actions (Promotions, Transfers, etc.)
/// once their EffectiveDate arrives, updating Employee Job Details and Employee Lifecycle.
/// </summary>
public class EmployeeActionsEffectiveJob
{
    private readonly IEmployeeActionService _employeeActions;
    private readonly ILogger<EmployeeActionsEffectiveJob> _logger;

    public EmployeeActionsEffectiveJob(
        IEmployeeActionService employeeActions,
        ILogger<EmployeeActionsEffectiveJob> logger)
    {
        _employeeActions = employeeActions;
        _logger = logger;
    }

    public async Task ExecuteAsync()
    {
        var applied = await _employeeActions.ApplyDueScheduledActionsAsync();
        if (applied > 0)
        {
            _logger.LogInformation("Applied {Count} scheduled employee action(s) on their effective date.", applied);
        }
    }
}
