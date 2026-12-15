# Website contact form

The public site loads ALTCHA from its own build when the contact form approaches the viewport or receives focus. The visitor checks the box. A signed proof is valid for five minutes on the issuing service and source IP. The widget and server verifier are separate from the contact payload, which only goes to the existing SNS topic after verification. The browser has no SNS client.

The HTTP API accepts the website origin and routes requests to the current Lambda alias in eu-west-1. The server validates the fields, checks the hidden website field and verifies the proof. A DynamoDB transaction consumes the nonce once and reserves a place in a rolling five-per-hour IP window. It also limits challenge creation to 30 per IP per fixed ten-minute period through a separate counter. Counters use a keyed hash of the gateway source address. DynamoDB TTL expiry is asynchronous. Message text, names, email addresses and raw addresses are excluded from that table and application logs. A failed or uncertain SNS attempt still consumes the proof and its quota. The function issues a single publish request.

## Operations

Use the repository root, Node 24, Corepack, the website AWS profile and region eu-west-1. The CloudFormation stack is `isecure-website-contact`. Run `corepack yarn test:contact`, `corepack yarn build:contact` and `uvx cfn-lint infrastructure/contact-service.yaml` before deployment.

1. For a new installation only, run `bash scripts/contact-service/deploy.sh bootstrap` and set the endpoint printed by the stack in `src/data/contact-service.json`.
2. Run `bash scripts/contact-service/deploy.sh verify` followed by `node scripts/contact-service/verify.mjs`. The latter requires a delivery-disabled version and checks real DynamoDB admission, replay and the sixth submission using synthetic data. A successful response in verification mode has `sent: false`.
3. Run `bash scripts/contact-service/deploy.sh enable` for the tested artifact. Check that the alias points to delivery mode and its role can publish to the intended topic. Never submit live test email without authorization.
4. Publish the site with the repository release workflow. Verify the widget in Finnish, English and Swedish. Then run `bash scripts/contact-service/deploy.sh cutover` to explicitly deny the former anonymous role publication to this topic. Check effective policy decisions for both roles. Existing open tabs may need reloading.
5. For later reviewed code releases use `bash scripts/contact-service/deploy.sh update`. The script requires the live browser block to remain enabled. Package versions are immutable and prior Lambda versions are retained. For a site rollback to the old form, `bash scripts/contact-service/deploy.sh restore-browser` reopens anonymous publishing. Only use it when the old form is actually being restored.

## Reuse

For a separate application reuse `src/utils/captcha.ts` and `scripts/contact-service/proof.mjs`. Supply that application's origin, action, independent signing secret and trusted source address. Consume each nonce atomically with the application's own rate budget. Keep any existing login controls in place. Proof of work only makes automation more expensive. A valid proof never authorizes an account or verifies a password.
