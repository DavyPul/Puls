const garminFixture = {
  async fetch(request) {
    const url = new URL(request.url)
    if (url.hostname !== 'personal.connectapi.garmin.com') return new Response(null, { status: 500 })
    const authorization = request.headers.get('Authorization')
    if (request.method === 'POST') {
      if (authorization === 'ApiKey fixture-redirect')
        return Response.redirect('https://other.example.test/', 307)
      if (authorization !== 'ApiKey fixture-normal') return new Response(null, { status: 401 })
      return new Response('fixture-bearer')
    }
    if (authorization !== 'Bearer fixture-bearer') return new Response(null, { status: 401 })
    if (url.pathname.endsWith('/search/activities') && url.searchParams.get('startDate') === '2026-12-12' &&
        url.searchParams.get('endDate') === '2026-12-19') {
      return Response.json([{startTimeLocal:'2026-12-18 17:20:00',activityId:618,
        activityType:{typeKey:'walking'},duration:1010}])
    }
    if (url.pathname.endsWith('/search/activities') && !url.searchParams.has('startDate')) {
      if (url.searchParams.get('start') !== '0') return Response.json([])
      return Response.json([
        {
          startTimeLocal: '2020-03-20 13:55:06',
          activityId: 123,
          activityType: { typeKey: 'padel' },
          duration: 1111,
        },
      ])
    }
    if (url.pathname.endsWith('/maxmet/daily/2025-12-20/2026-12-19'))
      return Response.json([{calendarDate:'2026-03-30',generic:{vo2MaxPreciseValue:47.6},cycling:{vo2MaxValue:51}}])
    if (url.pathname.endsWith('/fitnessage/v2/2026-12-19'))
      return Response.json({fitnessAge:41.5,achievableFitnessAge:39,unrelated:'excluded'})
    if (url.pathname.endsWith('/dailySleep'))
      return Response.json({dailySleepDTO: {skinTempDeviationCelsius: -0.3, sleepTimeSeconds: 27600},
        sleepLevels:[{startGMT:'2026-12-18T22:30:00Z',endGMT:'2026-12-19T05:10:00Z',activityLevel:1}]})
    if (url.pathname.endsWith('/bodyBattery/reports/daily')) {
      if (url.searchParams.get('chunks')!=='288') return new Response(null,{status:400})
      return Response.json([{date:'2026-12-19',bodyBatteryValuesArray:[
        [Date.parse('2026-12-19T07:11:00Z'),'MEASURED',52],[Date.parse('2026-12-19T07:13:00Z'),'MEASURED',45]]}])
    }
    if (url.pathname.endsWith('/usersummary/daily'))
      return Response.json({ calendarDate: '2026-12-19', totalSteps: 2026, bodyBatteryMostRecentValue: 52 })
    if (url.pathname.endsWith('/activity/123')) return Response.redirect('https://other.example.test/', 302)
    return new Response(null, { status: 204 })
  },
}

export default garminFixture
