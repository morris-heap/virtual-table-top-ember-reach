import { CfnOutput, Duration, Stack, type StackProps } from 'aws-cdk-lib'
import { CfnStage, CorsHttpMethod, HttpApi, WebSocketApi, WebSocketStage } from 'aws-cdk-lib/aws-apigatewayv2'
import { HttpLambdaIntegration, WebSocketLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations'
import { TableV2 } from 'aws-cdk-lib/aws-dynamodb'
import { PolicyStatement } from 'aws-cdk-lib/aws-iam'
import { Architecture, Function, Runtime } from 'aws-cdk-lib/aws-lambda'
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs'
import { StringParameter } from 'aws-cdk-lib/aws-ssm'
import type { Construct } from 'constructs'
import { AUTH_PARAMS } from './auth-stack.ts'
import { GSI1 } from './data-stack.ts'
import { bundle } from './bundle.ts'

export interface ApiStackProps extends StackProps {
  tableName: string
  portraitBucketName: string
  allowedOrigins: string[]
}

/** Lambda (Event Functions, on-demand) behind an API Gateway HTTP API. Routing and CORS live in api/src/handler.ts. */
export class ApiStack extends Stack {
  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props)

    const table = TableV2.fromTableName(this, 'Characters', props.tableName)

    const fn = new Function(this, 'Handler', {
      functionName: 'emberreach-api',
      code: bundle('lambda.ts'),
      handler: 'index.handler',
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(10),
      environment: {
        TABLE_NAME: props.tableName,
        PORTRAIT_BUCKET: props.portraitBucketName,
        ALLOWED_ORIGINS: props.allowedOrigins.join(','),
        // Published by EmberreachAuth; CloudFormation resolves them on every deploy of this stack.
        USER_POOL_ID: StringParameter.valueForStringParameter(this, AUTH_PARAMS.userPoolId),
        USER_POOL_CLIENT_ID: StringParameter.valueForStringParameter(this, AUTH_PARAMS.userPoolClientId),
        NODE_OPTIONS: '--enable-source-maps',
      },
      logGroup: new LogGroup(this, 'HandlerLogs', {
        logGroupName: '/aws/lambda/emberreach-api',
        retention: RetentionDays.ONE_MONTH,
      }),
    })
    // Exactly what api/src/store.ts and api/src/game-store.ts call. BatchGetItem reads a whole Game
    // list or roster in one request (VTTER-99); it is a separate action from GetItem.
    table.grant(fn, 'dynamodb:GetItem', 'dynamodb:BatchGetItem', 'dynamodb:Query', 'dynamodb:UpdateItem', 'dynamodb:DeleteItem')
    // Querying a GSI needs its own ARN: the table grant above does not cover index/*. Query only,
    // because an index is read-only (VTTER-76, ADR 0008).
    fn.addToRolePolicy(new PolicyStatement({
      actions: ['dynamodb:Query'],
      resources: [`${table.tableArn}/index/${GSI1}`],
    }))

    // Exactly what api/src/portrait-store.ts calls. ListBucket makes a missing portrait a 404 instead of a 403.
    fn.addToRolePolicy(new PolicyStatement({
      actions: ['s3:PutObject', 's3:GetObject', 's3:DeleteObject'],
      resources: [`arn:${this.partition}:s3:::${props.portraitBucketName}/*`],
    }))
    fn.addToRolePolicy(new PolicyStatement({
      actions: ['s3:ListBucket'],
      resources: [`arn:${this.partition}:s3:::${props.portraitBucketName}`],
    }))

    const api = new HttpApi(this, 'Api', {
      apiName: 'emberreach-api',
      description: 'Emberreach companion API (VTTER-57)',
      defaultIntegration: new HttpLambdaIntegration('Lambda', fn),
      // The gateway answers the browser's preflight checks, so the first page after signing in doesn't run the function
      // twice for every call (VTTER-279). It then ignores the function's own CORS headers, which local copies still use:
      // keep these the same as corsHeaders in api/src/handler.ts.
      corsPreflight: {
        allowOrigins: props.allowedOrigins,
        allowMethods: [CorsHttpMethod.GET, CorsHttpMethod.POST, CorsHttpMethod.PUT, CorsHttpMethod.DELETE, CorsHttpMethod.OPTIONS],
        allowHeaders: ['Content-Type', 'Authorization'],
        exposeHeaders: ['Retry-After'],
        maxAge: Duration.days(1),
      },
    })
    // One limit for everyone together, so a flood can't run up the bill. A first Home after signing in is 18 to 22 requests at
    // once, so the burst has to hold a whole group arriving together. The sums are in ADR 0003 (VTTER-279).
    const stage = api.defaultStage!.node.defaultChild as CfnStage
    stage.defaultRouteSettings = { throttlingRateLimit: 50, throttlingBurstLimit: 250 }

    new CfnOutput(this, 'ApiUrl', { value: api.apiEndpoint })

    // The live table (VTTER-87, docs/adr/0017-live-shared-table.md). A WebSocket API whose only job is to nudge open
    // Game pages after a change: no game state ever goes over it. Its own small function (api/src/live-lambda.ts)
    // records who has a socket open on which Game; the function above sends the nudges.
    const liveFn = new Function(this, 'LiveHandler', {
      functionName: 'emberreach-live',
      code: bundle('live-lambda.ts'),
      handler: 'index.handler',
      runtime: Runtime.NODEJS_22_X,
      architecture: Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.seconds(10),
      environment: {
        TABLE_NAME: props.tableName,
        ALLOWED_ORIGINS: props.allowedOrigins.join(','),
        NODE_OPTIONS: '--enable-source-maps',
      },
      logGroup: new LogGroup(this, 'LiveHandlerLogs', {
        logGroupName: '/aws/lambda/emberreach-live',
        retention: RetentionDays.ONE_MONTH,
      }),
    })
    // Exactly what api/src/live-store.ts (DynamoConnectionStore) and the membership check in game-store.ts call.
    table.grant(liveFn, 'dynamodb:GetItem', 'dynamodb:UpdateItem', 'dynamodb:DeleteItem')

    const live = new WebSocketApi(this, 'LiveApi', {
      apiName: 'emberreach-live',
      description: 'Emberreach live table nudges (VTTER-87)',
      connectRouteOptions: { integration: new WebSocketLambdaIntegration('LiveConnect', liveFn) },
      disconnectRouteOptions: { integration: new WebSocketLambdaIntegration('LiveDisconnect', liveFn) },
      defaultRouteOptions: { integration: new WebSocketLambdaIntegration('LiveDefault', liveFn) },
    })
    const liveStage = new WebSocketStage(this, 'LiveStage', {
      webSocketApi: live,
      stageName: 'live',
      autoDeploy: true,
      // Pages connect once and ping every few minutes; this is far above a real table and stops a flood.
      throttle: { rateLimit: 20, burstLimit: 40 },
    })
    // The REST function posts nudges to open sockets, and only that: ManageConnections on this stage's connections.
    liveStage.grantManagementApiAccess(fn)
    fn.addEnvironment('LIVE_MANAGEMENT_URL', liveStage.callbackUrl)
    fn.addEnvironment('LIVE_SOCKET_URL', liveStage.url)

    new CfnOutput(this, 'LiveUrl', { value: liveStage.url })
  }
}
