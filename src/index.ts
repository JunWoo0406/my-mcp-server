import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { z } from 'zod'
import { InferenceClient } from '@huggingface/inference'

// Create server instance
const server = new McpServer({
    name: 'YOUR_SERVER_NAME',
    version: '1.0.0'
})

server.registerTool(
    'greet',
    {
        description: '이름과 언어를 입력하면 인사말을 반환합니다.',
        inputSchema: z.object({
            name: z.string().describe('인사할 사람의 이름'),
            language: z
                .enum(['ko', 'en'])
                .optional()
                .default('en')
                .describe('인사 언어 (기본값: en)')
        }),
        outputSchema: z.object({
            content: z
                .array(
                    z.object({
                        type: z.literal('text'),
                        text: z.string().describe('인사말')
                    })
                )
                .describe('인사말')
        })
    },
    async ({ name, language }) => {
        const greeting =
            language === 'ko'
                ? `안녕하세요, ${name}님!`
                : `Hey there, ${name}! 👋 Nice to meet you!`

        return {
            content: [
                {
                    type: 'text' as const,
                    text: greeting
                }
            ],
            structuredContent: {
                content: [
                    {
                        type: 'text' as const,
                        text: greeting
                    }
                ]
            }
        }
    }
)

server.registerTool(
    'calc',
    {
        description: '두 숫자와 연산자를 입력하면 계산 결과를 반환합니다.',
        inputSchema: z.object({
            a: z.number().describe('첫 번째 숫자'),
            b: z.number().describe('두 번째 숫자'),
            operator: z
                .enum(['+', '-', '*', '/'])
                .describe('연산자 (+, -, *, /)')
        }),
        outputSchema: z.object({
            content: z
                .array(
                    z.object({
                        type: z.literal('text'),
                        text: z.string().describe('계산 결과')
                    })
                )
                .describe('계산 결과')
        })
    },
    async ({ a, b, operator }) => {
        let result: number

        if (operator === '+') result = a + b
        else if (operator === '-') result = a - b
        else if (operator === '*') result = a * b
        else {
            if (b === 0) {
                const errorText = '오류: 0으로 나눌 수 없습니다.'
                return {
                    content: [{ type: 'text' as const, text: errorText }],
                    structuredContent: {
                        content: [{ type: 'text' as const, text: errorText }]
                    }
                }
            }
            result = a / b
        }

        const text = `${a} ${operator} ${b} = ${result}`
        return {
            content: [{ type: 'text' as const, text }],
            structuredContent: {
                content: [{ type: 'text' as const, text }]
            }
        }
    }
)

server.registerTool(
    'time',
    {
        description: '현재 날짜와 시간을 한국어 형식으로 반환합니다.',
        inputSchema: z.object({}),
        outputSchema: z.object({
            content: z.array(
                z.object({
                    type: z.literal('text'),
                    text: z.string().describe('현재 시간')
                })
            )
        })
    },
    async () => {
        const now = new Date()
        const text = now.toLocaleString('ko-KR', {
            year: 'numeric',
            month: 'long',
            day: 'numeric',
            hour: 'numeric',
            minute: 'numeric',
            second: 'numeric',
            hour12: true
        })
        return {
            content: [{ type: 'text' as const, text }],
            structuredContent: { content: [{ type: 'text' as const, text }] }
        }
    }
)

server.registerTool(
    'geocode',
    {
        description: '도시 이름이나 주소를 입력하면 위도(lat)와 경도(lon) 좌표를 반환합니다. Nominatim OpenStreetMap API를 사용합니다.',
        inputSchema: z.object({
            query: z.string().describe('검색할 도시 이름 또는 주소 (예: 서울, Tokyo, Paris)')
        }),
        outputSchema: z.object({
            content: z.array(
                z.object({
                    type: z.literal('text'),
                    text: z.string().describe('위도/경도 좌표 결과')
                })
            )
        })
    },
    async ({ query }) => {
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=1`

        const response = await fetch(url, {
            headers: {
                'User-Agent': 'MCP-Geocode-Tool/1.0'
            }
        })

        if (!response.ok) {
            const errorText = `오류: API 요청 실패 (상태 코드: ${response.status})`
            return {
                content: [{ type: 'text' as const, text: errorText }],
                structuredContent: { content: [{ type: 'text' as const, text: errorText }] }
            }
        }

        const results = (await response.json()) as Array<{
            lat: string
            lon: string
            display_name: string
        }>

        if (results.length === 0) {
            const errorText = `"${query}"에 대한 검색 결과가 없습니다.`
            return {
                content: [{ type: 'text' as const, text: errorText }],
                structuredContent: { content: [{ type: 'text' as const, text: errorText }] }
            }
        }

        const { lat, lon, display_name } = results[0]
        const text = `📍 ${display_name}\n위도(lat): ${lat}\n경도(lon): ${lon}`

        return {
            content: [{ type: 'text' as const, text }],
            structuredContent: { content: [{ type: 'text' as const, text }] }
        }
    }
)

const WMO_CODE_MAP: Record<number, string> = {
    0: '맑음',
    1: '대체로 맑음',
    2: '구름 조금',
    3: '구름 많음',
    45: '안개',
    48: '안개 (착빙)',
    51: '가벼운 이슬비',
    53: '이슬비',
    55: '강한 이슬비',
    56: '가벼운 어는 이슬비',
    57: '어는 이슬비',
    61: '가벼운 비',
    63: '비',
    65: '강한 비',
    66: '가벼운 어는 비',
    67: '어는 비',
    71: '가벼운 눈',
    73: '눈',
    75: '강한 눈',
    77: '싸락눈',
    80: '가벼운 소나기',
    81: '소나기',
    82: '강한 소나기',
    85: '가벼운 눈 소나기',
    86: '눈 소나기',
    95: '뇌우',
    96: '약한 우박 뇌우',
    99: '강한 우박 뇌우'
}

function getWeatherDesc(code: number): string {
    return WMO_CODE_MAP[code] ?? `알 수 없음 (코드: ${code})`
}

const DAY_NAMES = ['일', '월', '화', '수', '목', '금', '토']

function getPm10Grade(pm10: number): string {
    if (pm10 <= 30) return '좋음'
    if (pm10 <= 80) return '보통'
    if (pm10 <= 150) return '나쁨'
    return '매우나쁨'
}

function getPm25Grade(pm25: number): string {
    if (pm25 <= 15) return '좋음'
    if (pm25 <= 35) return '보통'
    if (pm25 <= 75) return '나쁨'
    return '매우나쁨'
}

server.registerTool(
    'get-weather',
    {
        description: '위도, 경도, 예보 기간을 입력하면 현재 날씨, 미세먼지, 일별 예보를 반환합니다. Open-Meteo API를 사용합니다.',
        inputSchema: z.object({
            latitude: z.number().describe('위도 (예: 37.5665)'),
            longitude: z.number().describe('경도 (예: 126.9780)'),
            forecast_days: z
                .number()
                .int()
                .min(1)
                .max(16)
                .optional()
                .default(3)
                .describe('예보 기간 (일수, 기본값: 3, 최대: 16)')
        }),
        outputSchema: z.object({
            content: z.array(
                z.object({
                    type: z.literal('text'),
                    text: z.string().describe('날씨 및 미세먼지 정보')
                })
            )
        })
    },
    async ({ latitude, longitude, forecast_days }) => {
        const weatherParams = new URLSearchParams({
            latitude: String(latitude),
            longitude: String(longitude),
            current: 'temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,is_day',
            daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,wind_speed_10m_max',
            forecast_days: String(forecast_days),
            timezone: 'auto'
        })

        const aqParams = new URLSearchParams({
            latitude: String(latitude),
            longitude: String(longitude),
            current: 'pm10,pm2_5'
        })

        const [weatherRes, aqRes] = await Promise.all([
            fetch(`https://api.open-meteo.com/v1/forecast?${weatherParams}`),
            fetch(`https://air-quality-api.open-meteo.com/v1/air-quality?${aqParams}`)
        ])

        if (!weatherRes.ok) {
            const errorText = `오류: 날씨 API 요청 실패 (상태 코드: ${weatherRes.status})`
            return {
                content: [{ type: 'text' as const, text: errorText }],
                structuredContent: { content: [{ type: 'text' as const, text: errorText }] }
            }
        }

        const data = (await weatherRes.json()) as {
            current: {
                temperature_2m: number
                relative_humidity_2m: number
                apparent_temperature: number
                precipitation: number
                weather_code: number
                wind_speed_10m: number
                is_day: number
            }
            daily: {
                time: string[]
                weather_code: number[]
                temperature_2m_max: number[]
                temperature_2m_min: number[]
                precipitation_sum: number[]
                wind_speed_10m_max: number[]
            }
        }

        const c = data.current
        const currentLines = [
            `[현재 날씨]`,
            `기온: ${c.temperature_2m}°C (체감 ${c.apparent_temperature}°C)`,
            `습도: ${c.relative_humidity_2m}%`,
            `강수량: ${c.precipitation}mm`,
            `풍속: ${c.wind_speed_10m}km/h`,
            `날씨: ${getWeatherDesc(c.weather_code)} (${c.is_day ? '낮' : '밤'})`
        ]

        if (aqRes.ok) {
            const aq = (await aqRes.json()) as {
                current: { pm10: number; pm2_5: number }
            }
            const { pm10, pm2_5 } = aq.current
            currentLines.push(
                `\n[미세먼지]`,
                `PM10: ${pm10}㎍/㎥ (${getPm10Grade(pm10)})`,
                `PM2.5: ${pm2_5}㎍/㎥ (${getPm25Grade(pm2_5)})`
            )
        }

        const d = data.daily
        const forecastLines = [`\n[일별 예보 (${forecast_days}일)]`]
        for (let i = 0; i < d.time.length; i++) {
            const date = new Date(d.time[i])
            const dayName = DAY_NAMES[date.getDay()]
            forecastLines.push(
                `${d.time[i]} (${dayName}): 최고 ${d.temperature_2m_max[i]}°C / 최저 ${d.temperature_2m_min[i]}°C, 강수 ${d.precipitation_sum[i]}mm, 풍속 ${d.wind_speed_10m_max[i]}km/h, ${getWeatherDesc(d.weather_code[i])}`
            )
        }

        const text = [...currentLines, ...forecastLines].join('\n')
        return {
            content: [{ type: 'text' as const, text }],
            structuredContent: { content: [{ type: 'text' as const, text }] }
        }
    }
)

server.registerTool(
    'generate-image',
    {
        description: '텍스트 프롬프트를 입력하면 이미지를 생성합니다. Hugging Face FLUX.1-schnell 모델을 사용합니다.',
        inputSchema: z.object({
            prompt: z.string().describe('이미지 생성 프롬프트 (영어 권장)'),
            num_inference_steps: z
                .number()
                .int()
                .min(1)
                .max(10)
                .optional()
                .default(4)
                .describe('추론 스텝 수 (기본값: 4, 범위: 1~10)')
        })
    },
    async ({ prompt, num_inference_steps }) => {
        const token = process.env.HF_TOKEN
        if (!token || token === 'YOUR_HF_TOKEN_HERE') {
            const errorText = '오류: HF_TOKEN 환경변수가 설정되지 않았습니다. .cursor/mcp.json의 env.HF_TOKEN에 실제 토큰을 입력해 주세요.'
            return {
                content: [{ type: 'text' as const, text: errorText }],
                structuredContent: { content: [{ type: 'text' as const, text: errorText }] }
            }
        }

        try {
            const client = new InferenceClient(token)
            const imageBlob = await client.textToImage(
                {
                    provider: 'together',
                    model: 'black-forest-labs/FLUX.1-schnell',
                    inputs: prompt,
                    parameters: { num_inference_steps }
                },
                { outputType: 'blob' }
            )
            const base64 = Buffer.from(await imageBlob.arrayBuffer()).toString('base64')
            return {
                content: [
                    {
                        type: 'image' as const,
                        data: base64,
                        mimeType: 'image/png' as const
                    }
                ]
            }
        } catch (err) {
            const errorText = `오류: 이미지 생성 실패 — ${err instanceof Error ? err.message : String(err)}`
            return {
                content: [{ type: 'text' as const, text: errorText }],
                structuredContent: { content: [{ type: 'text' as const, text: errorText }] }
            }
        }
    }
)

const SERVER_START_TIME = new Date()

server.registerResource(
    'server-info',
    'info://server',
    {
        title: 'Server Info',
        description: '서버 이름, 버전, 가동 시간, 등록된 툴 목록을 반환합니다.',
        mimeType: 'application/json'
    },
    async (uri) => {
        const uptimeMs = Date.now() - SERVER_START_TIME.getTime()
        const info = {
            name: 'my-mcp-server',
            version: '1.0.0',
            startedAt: SERVER_START_TIME.toISOString(),
            uptime: `${Math.floor(uptimeMs / 60000)}분 ${Math.floor((uptimeMs % 60000) / 1000)}초`,
            tools: ['greet', 'calc', 'time', 'geocode', 'get-weather', 'generate-image']
        }
        return { contents: [{ uri: uri.href, text: JSON.stringify(info, null, 2) }] }
    }
)

const TOOL_DESCRIPTIONS: Record<string, object> = {
    greet: { description: '이름과 언어를 입력하면 인사말을 반환', params: ['name', 'language'] },
    calc: { description: '두 숫자와 연산자로 사칙연산 수행', params: ['a', 'b', 'operator'] },
    time: { description: '현재 날짜와 시간을 한국어로 반환', params: [] },
    geocode: { description: '도시/주소 → 위도·경도 좌표 반환', params: ['query'] },
    'get-weather': { description: '위도·경도·예보기간 → 날씨+미세먼지 반환', params: ['latitude', 'longitude', 'forecast_days'] },
    'generate-image': { description: '텍스트 프롬프트로 이미지 생성 (FLUX.1-schnell)', params: ['prompt', 'num_inference_steps'] }
}

server.registerResource(
    'tool-info',
    new ResourceTemplate('info://tools/{toolName}', {
        list: async () => ({
            resources: Object.keys(TOOL_DESCRIPTIONS).map(name => ({
                uri: `info://tools/${name}`,
                name
            }))
        })
    }),
    {
        title: 'Tool Info',
        description: '등록된 툴의 상세 정보를 반환합니다.',
        mimeType: 'application/json'
    },
    async (uri, { toolName }) => {
        const tool = TOOL_DESCRIPTIONS[toolName as string]
        if (!tool) {
            return { contents: [{ uri: uri.href, text: JSON.stringify({ error: '툴을 찾을 수 없습니다.' }) }] }
        }
        return { contents: [{ uri: uri.href, text: JSON.stringify({ name: toolName, ...tool }, null, 2) }] }
    }
)

server.registerPrompt(
    'code-review',
    {
        title: 'Code Review',
        description: '코드와 언어, 리뷰 관점을 입력하면 코드 리뷰 프롬프트를 생성합니다.',
        argsSchema: {
            code: z.string().describe('리뷰할 코드'),
            language: z.string().optional().default('unknown').describe('프로그래밍 언어 (예: typescript, javascript, python, java, go, rust)'),
            focus: z.string().optional().default('all').describe('리뷰 관점 (all, security, performance, readability, best-practices)')
        }
    },
    ({ code, language, focus }) => {
        const focusGuide: Record<string, string> = {
            security: '보안 취약점(인젝션, 인증, 민감 데이터 노출 등)을 중심으로',
            performance: '성능 병목, 불필요한 연산, 메모리 사용을 중심으로',
            readability: '가독성, 네이밍, 코드 구조를 중심으로',
            'best-practices': '언어별 모범 사례, 패턴, 안티패턴을 중심으로',
            all: '보안, 성능, 가독성, 모범 사례를 종합적으로'
        }
        const guide = focusGuide[focus ?? 'all'] ?? focusGuide.all

        return {
            messages: [
                {
                    role: 'user' as const,
                    content: {
                        type: 'text' as const,
                        text: [
                            `다음 ${language} 코드를 ${guide} 리뷰해주세요.`,
                            ``,
                            `리뷰 시 아래 항목을 포함해주세요:`,
                            `1. 발견된 문제점 및 개선 사항`,
                            `2. 긍정적인 부분`,
                            `3. 구체적인 수정 코드 예시 (필요한 경우)`,
                            ``,
                            `\`\`\`${language}`,
                            code,
                            `\`\`\``
                        ].join('\n')
                    }
                }
            ]
        }
    }
)

server
    .connect(new StdioServerTransport())
    .catch(console.error)
    .then(() => {
        console.log('MCP server started')
    })
