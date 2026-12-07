using OpenSkyHRM.Application.Services;

using OpenSkyHRM.Domain;

using OpenSkyHRM.Domain.Enums;

using Xunit;



namespace OpenSkyHRM.Application.Tests;



public class CasualLeaveNewHireAccrualTests

{

    [Fact]

    public void ShopOfficeCasual_Disabled_JoiningYear_IsZero()

    {

        var join = new DateTime(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc);

        var asOf = new DateTime(2026, 6, 15, 0, 0, 0, DateTimeKind.Utc);

        var entitled = LeaveEntitlementService.CalculateShopOfficeCasual(

            join,

            2026,

            asOf,

            CasualLeaveNewHireAccrualSettings.Disabled,

            employmentType: nameof(EmploymentType.FullTimeProbation));

        Assert.Equal(0m, entitled);

    }



    [Fact]

    public void ShopOfficeCasual_Enabled_HalfDayPerCompletedMonthUntilPermanency()

    {

        var join = new DateTime(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc);

        var asOf = new DateTime(2026, 6, 30, 0, 0, 0, DateTimeKind.Utc);

        var opts = new CasualLeaveNewHireAccrualOptions(Enabled: true);

        var entitled = LeaveEntitlementService.CalculateShopOfficeCasual(

            join, 2026, asOf, opts, employmentType: nameof(EmploymentType.FullTimeProbation));

        Assert.Equal(2m, entitled);

    }



    [Fact]

    public void ShopOfficeCasual_Enabled_UsesJoinThroughPermanencyNotCalendarCap()

    {

        var join = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

        var perm = new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc);

        var asOf = new DateTime(2026, 9, 30, 0, 0, 0, DateTimeKind.Utc);

        var opts = new CasualLeaveNewHireAccrualOptions(Enabled: true);

        var entitled = LeaveEntitlementService.CalculateShopOfficeCasual(

            join, 2026, asOf, opts, perm, employmentType: nameof(EmploymentType.FullTimeProbation));

        Assert.Equal(4.5m, entitled);

    }



    [Fact]

    public void ShopOfficeCasual_SecondCalendarYear_AlwaysSeven()

    {

        var join = new DateTime(2025, 6, 1, 0, 0, 0, DateTimeKind.Utc);

        var asOf = new DateTime(2026, 1, 15, 0, 0, 0, DateTimeKind.Utc);

        var entitled = LeaveEntitlementService.CalculateShopOfficeCasual(

            join, 2026, asOf, CasualLeaveNewHireAccrualSettings.Disabled);

        Assert.Equal(7m, entitled);

    }



    [Fact]

    public void ShopOfficeCasual_AfterPermanency_ProRatedSevenEvenWhenAccrualDisabled()

    {

        var join = new DateTime(2026, 1, 15, 0, 0, 0, DateTimeKind.Utc);

        var perm = new DateTime(2026, 7, 1, 0, 0, 0, DateTimeKind.Utc);

        var asOf = new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc);

        var entitled = LeaveEntitlementService.CalculateShopOfficeCasual(

            join, 2026, asOf, CasualLeaveNewHireAccrualSettings.Disabled, perm);

        Assert.Equal(3.5m, entitled);

    }



    [Fact]

    public void ShopOfficeCasual_NoManualPermanency_NoPostPermanencyCasualEvenIfProbationEndSet()

    {

        var join = new DateTime(2026, 1, 15, 0, 0, 0, DateTimeKind.Utc);

        var probationEnd = new DateTime(2026, 6, 30, 0, 0, 0, DateTimeKind.Utc);

        var asOf = new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc);

        var entitled = LeaveEntitlementService.CalculateShopOfficeCasual(

            join,

            2026,

            asOf,

            CasualLeaveNewHireAccrualSettings.Disabled,

            dateOfPermanency: null,

            probationEndDate: probationEnd,

            employmentType: nameof(EmploymentType.FullTimePermanent));

        Assert.Equal(0m, entitled);

    }



    [Fact]

    public void ShopOfficeCasual_Enabled_StopsHalfDayAccrualAtPermanency()

    {

        var join = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);

        var perm = new DateTime(2026, 4, 1, 0, 0, 0, DateTimeKind.Utc);

        var asOf = new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc);

        var opts = new CasualLeaveNewHireAccrualOptions(Enabled: true);

        var entitled = LeaveEntitlementService.CalculateShopOfficeCasual(

            join, 2026, asOf, opts, perm, employmentType: nameof(EmploymentType.FullTimeProbation));

        Assert.Equal(6.75m, entitled);

    }

    [Fact]
    public void ShopOfficeCasual_Enabled_CapsAtMaxMonths()
    {
        var join = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        var asOf = new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc);
        var opts = new CasualLeaveNewHireAccrualOptions(
            Enabled: true,
            Target: NewHireHalfDayAccrualTarget.Casual,
            MaxMonths: 6);
        var entitled = LeaveEntitlementService.CalculateShopOfficeCasual(
            join, 2026, asOf, opts, employmentType: nameof(EmploymentType.FullTimeProbation));
        Assert.Equal(3m, entitled);
    }

    [Fact]
    public void ShopOfficeCasual_TargetAnnual_DoesNotAccrueCasual()
    {
        var join = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        var asOf = new DateTime(2026, 6, 30, 0, 0, 0, DateTimeKind.Utc);
        var opts = new CasualLeaveNewHireAccrualOptions(
            Enabled: true,
            Target: NewHireHalfDayAccrualTarget.Annual,
            MaxMonths: 6);
        var entitled = LeaveEntitlementService.CalculateShopOfficeCasual(
            join, 2026, asOf, opts, employmentType: nameof(EmploymentType.FullTimeProbation));
        Assert.Equal(0m, entitled);
    }

    [Fact]
    public void ShopOfficeAnnual_TargetAnnual_AccruesHalfDayInJoiningYear()
    {
        var join = new DateTime(2026, 3, 1, 0, 0, 0, DateTimeKind.Utc);
        var asOf = new DateTime(2026, 6, 30, 0, 0, 0, DateTimeKind.Utc);
        var opts = new CasualLeaveNewHireAccrualOptions(
            Enabled: true,
            Target: NewHireHalfDayAccrualTarget.Annual,
            MaxMonths: 6);
        var entitled = LeaveEntitlementService.CalculateShopOfficeAnnual(
            join, 2026, asOf, nameof(EmploymentType.FullTimeProbation), null, null, opts);
        Assert.Equal(2m, entitled);
    }

    [Fact]
    public void ShopOfficeAnnual_TargetAnnual_CapsAtMaxMonthsAcrossYears()
    {
        var join = new DateTime(2026, 10, 1, 0, 0, 0, DateTimeKind.Utc);
        var opts = new CasualLeaveNewHireAccrualOptions(
            Enabled: true,
            Target: NewHireHalfDayAccrualTarget.Annual,
            MaxMonths: 6);

        // Oct, Nov, Dec 2026 = 3 months -> 1.5 days
        var year1 = LeaveEntitlementService.CalculateShopOfficeAnnual(
            join, 2026, new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc),
            nameof(EmploymentType.FullTimeProbation), null, null, opts);
        Assert.Equal(1.5m, year1);

        // Still pre-permanency in Dec 2027: only 3 remaining months of the 6-month cap -> 1.5 days
        var year2 = LeaveEntitlementService.CalculateShopOfficeAnnual(
            join, 2027, new DateTime(2027, 12, 31, 0, 0, 0, DateTimeKind.Utc),
            nameof(EmploymentType.FullTimeProbation), null, null, opts);
        Assert.Equal(1.5m, year2);
    }

    [Fact]
    public void ShopOfficeAnnual_TargetAnnual_StopsAtPermanency()
    {
        var join = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        var perm = new DateTime(2026, 4, 1, 0, 0, 0, DateTimeKind.Utc);
        var opts = new CasualLeaveNewHireAccrualOptions(
            Enabled: true,
            Target: NewHireHalfDayAccrualTarget.Annual,
            MaxMonths: 12);

        // Jan, Feb, Mar completed before permanency on Apr 1 -> 1.5 days in joining year
        var year1 = LeaveEntitlementService.CalculateShopOfficeAnnual(
            join, 2026, new DateTime(2026, 12, 31, 0, 0, 0, DateTimeKind.Utc),
            nameof(EmploymentType.FullTimePermanent), perm, null, opts);
        Assert.Equal(1.5m, year1);

        // Next year: full join-quarter Shop & Office annual leave (Jan join -> 14 days)
        var year2 = LeaveEntitlementService.CalculateShopOfficeAnnual(
            join, 2027, new DateTime(2027, 6, 30, 0, 0, 0, DateTimeKind.Utc),
            nameof(EmploymentType.FullTimePermanent), perm, null, opts);
        Assert.Equal(14m, year2);
    }

    [Fact]
    public void ShopOfficeBoth_TargetBoth_AccruesBothCasualAndAnnual()
    {
        var join = new DateTime(2026, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        var asOf = new DateTime(2026, 8, 31, 0, 0, 0, DateTimeKind.Utc);
        var opts = new CasualLeaveNewHireAccrualOptions(
            Enabled: true,
            Target: NewHireHalfDayAccrualTarget.Both,
            MaxMonths: 5);

        var casual = LeaveEntitlementService.CalculateShopOfficeCasual(
            join, 2026, asOf, opts, employmentType: nameof(EmploymentType.FullTimeProbation));
        var annual = LeaveEntitlementService.CalculateShopOfficeAnnual(
            join, 2026, asOf, nameof(EmploymentType.FullTimeProbation), null, null, opts);

        Assert.Equal(2.5m, casual);
        Assert.Equal(2.5m, annual);
    }

    [Fact]
    public void SettingsParse_ParsesTargetAndMonths()
    {
        var parsed = CasualLeaveNewHireAccrualSettings.Parse(new Dictionary<string, string>
        {
            [CasualLeaveNewHireAccrualSettings.EnabledKey] = "true",
            [CasualLeaveNewHireAccrualSettings.TargetKey] = "Both",
            [CasualLeaveNewHireAccrualSettings.MonthsKey] = "6",
        });

        Assert.True(parsed.Enabled);
        Assert.Equal(NewHireHalfDayAccrualTarget.Both, parsed.Target);
        Assert.Equal(6, parsed.MaxMonths);
        Assert.True(parsed.AppliesToCasual);
        Assert.True(parsed.AppliesToAnnual);

        var unlimited = CasualLeaveNewHireAccrualSettings.Parse("true", "Annual", "0");
        Assert.Equal(NewHireHalfDayAccrualTarget.Annual, unlimited.Target);
        Assert.Null(unlimited.MaxMonths);
        Assert.False(unlimited.AppliesToCasual);
        Assert.True(unlimited.AppliesToAnnual);
    }

}

