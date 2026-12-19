import { chatStrings } from './chats'
import { signInArabicMessages } from '@/lib/i18n/messages/sign-in-ar'
import { arSitesDictionary } from './sites'
import { arCampaignsDictionary } from './campaigns'
import { arFunctionsDictionary } from './functions'
import { arReviewsDictionary } from './reviews'
import { arAlternativesDictionary } from './alternatives'
import { arAccountGlobalDictionary } from './account-global'
import { arDatabasesDictionary } from './databases'
import { arProductPagesDictionary } from './product-pages'
import { arAuthStorageDictionary } from './auth-storage'
import { arProjectMiscDictionary } from './project-misc'
import { arVideosDictionary } from './videos'
import { arSolutionsDictionary } from './solutions'
import { arPricingDictionary } from './pricing'
import { arMarketingDictionary } from './marketing'
import { arOrganizationsDictionary } from './organizations'
import { arSharedUiDictionary } from './shared-ui'
import { arOnboardingDictionary } from './onboarding'
import { arSandboxesDictionary } from './sandboxes'
import { arEnterpriseDictionary } from './enterprise'
import { arAdditionalDictionary } from './additional'

export const arDictionary: Record<string, string> = {
  ...arSitesDictionary,
  ...arCampaignsDictionary,
  ...arFunctionsDictionary,
  ...arReviewsDictionary,
  ...arAlternativesDictionary,
  ...arAccountGlobalDictionary,
  ...arDatabasesDictionary,
  ...arProductPagesDictionary,
  ...arAuthStorageDictionary,
  ...arProjectMiscDictionary,
  ...arVideosDictionary,
  ...arSolutionsDictionary,
  ...arPricingDictionary,
  ...arMarketingDictionary,
  ...arOrganizationsDictionary,
  ...arSharedUiDictionary,
  ...arOnboardingDictionary,
  ...arSandboxesDictionary,
  ...arEnterpriseDictionary,
  ...arAdditionalDictionary,
  ...signInArabicMessages,
  ...chatStrings,
}
