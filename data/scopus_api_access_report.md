# Elsevier Scopus API Access & Entitlement Report

- **Tested At:** `2026-12-12T06:11:48.593111+00:00`
- **Authentication:** `X-ELS-APIKey` from `.env.local` (no `SCOPUS_INSTTOKEN`)
- **Sample IDs Used:** Author `7004212771`, Scopus ID `105055250142`, Affiliation `60015004`

## Endpoint & View Matrix

| API | View | Status | Result | Rate Limit (Rem / Limit) | X-ELS-Status |
| :--- | :--- | :---: | :--- | :---: | :--- |
| Author Search | `STANDARD` | `401` | Authentication problem (401 Unauthorized) | 5000 / 5000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Author Search | `COMPLETE` | `400` | Invalid request or query (400 Bad Request) | 5000 / 5000 | INVALID_INPUT - View parameter entered is not valid for this service |
| Author Retrieval | `LIGHT` | `401` | Authentication problem (401 Unauthorized) | 5000 / 5000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Author Retrieval | `STANDARD` | `401` | Authentication problem (401 Unauthorized) | 5000 / 5000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Author Retrieval | `ENHANCED` | `401` | Authentication problem (401 Unauthorized) | 5000 / 5000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Author Retrieval | `METRICS` | `401` | Authentication problem (401 Unauthorized) | 5000 / 5000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Scopus Search | `STANDARD` | `200` | Request successful (200 OK) | 19995 / 20000 | OK |
| Scopus Search | `COMPLETE` | `401` | Authentication problem (401 Unauthorized) | 19994 / 20000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Affiliation Search | `STANDARD` | `401` | Authentication problem (401 Unauthorized) | 5000 / 5000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Affiliation Retrieval | `LIGHT` | `401` | Authentication problem (401 Unauthorized) | 5000 / 5000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Affiliation Retrieval | `STANDARD` | `401` | Authentication problem (401 Unauthorized) | 5000 / 5000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Affiliation Retrieval | `ENHANCED` | `400` | Invalid request or query (400 Bad Request) | 5000 / 5000 | INVALID_INPUT - View parameter entered is not valid for this service |
| Abstract Retrieval | `META` | `200` | Request successful (200 OK) | 9998 / 10000 | OK |
| Abstract Retrieval | `META_ABS` | `401` | Authentication problem (401 Unauthorized) | 9997 / 10000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Abstract Retrieval | `FULL` | `401` | Authentication problem (401 Unauthorized) | 9997 / 10000 | AUTHORIZATION_ERROR - The requestor is not authorized to access the requested view or fields of the resource |
| Citation Overview | `STANDARD` | `403` | Access or entitlement restriction (403 Forbidden) | — / — | AUTHENTICATION_ERROR - Requestor configuration settings insufficient for access to this resource. |
| Scopus Search (ORCID Query) | `STANDARD` | `200` | Request successful (200 OK) | 19994 / 20000 | OK |
| Scopus Search (FIRSTAUTH+AFFIL) | `STANDARD` | `200` | Request successful (200 OK) | 19993 / 20000 | OK |
| Scopus Search (SUBJAREA Filter) | `STANDARD` | `200` | Request successful (200 OK) | 19992 / 20000 | OK |
| Serial Title (ISSN Subject Areas) | `default` | `200` | Request successful (200 OK) | 19998 / 20000 | OK |

## Accessible Fields by Working Endpoint

### Scopus Search (`STANDARD`)

- `search-results`
- `search-results.entry`
- `search-results.entry[].@_fa`
- `search-results.entry[].affiliation`
- `search-results.entry[].article-number`
- `search-results.entry[].citedby-count`
- `search-results.entry[].dc:creator`
- `search-results.entry[].dc:identifier`
- `search-results.entry[].dc:title`
- `search-results.entry[].eid`
- `search-results.entry[].freetoread`
- `search-results.entry[].freetoreadLabel`
- `search-results.entry[].link`
- `search-results.entry[].openaccess`
- `search-results.entry[].openaccessFlag`
- `search-results.entry[].prism:aggregationType`
- `search-results.entry[].prism:coverDate`
- `search-results.entry[].prism:coverDisplayDate`
- `search-results.entry[].prism:doi`
- `search-results.entry[].prism:eIssn`
- `search-results.entry[].prism:issueIdentifier`
- `search-results.entry[].prism:pageRange`
- `search-results.entry[].prism:publicationName`
- `search-results.entry[].prism:url`
- `search-results.entry[].prism:volume`
- `search-results.entry[].source-id`
- `search-results.entry[].subtype`
- `search-results.entry[].subtypeDescription`
- `search-results.link`
- `search-results.link[].@_fa`
- `search-results.link[].@href`
- `search-results.link[].@ref`
- `search-results.link[].@type`
- `search-results.opensearch:Query`
- `search-results.opensearch:Query.@role`
- `search-results.opensearch:Query.@searchTerms`
- `search-results.opensearch:Query.@startPage`
- `search-results.opensearch:itemsPerPage`
- `search-results.opensearch:startIndex`
- `search-results.opensearch:totalResults`

### Abstract Retrieval (`META`)

- `abstracts-retrieval-response`
- `abstracts-retrieval-response.affiliation`
- `abstracts-retrieval-response.affiliation[].affiliation-city`
- `abstracts-retrieval-response.affiliation[].affiliation-country`
- `abstracts-retrieval-response.affiliation[].affilname`
- `abstracts-retrieval-response.coredata`
- `abstracts-retrieval-response.coredata.article-number`
- `abstracts-retrieval-response.coredata.citedby-count`
- `abstracts-retrieval-response.coredata.dc:creator`
- `abstracts-retrieval-response.coredata.dc:creator.author`
- `abstracts-retrieval-response.coredata.dc:identifier`
- `abstracts-retrieval-response.coredata.dc:publisher`
- `abstracts-retrieval-response.coredata.dc:title`
- `abstracts-retrieval-response.coredata.eid`
- `abstracts-retrieval-response.coredata.link`
- `abstracts-retrieval-response.coredata.openaccess`
- `abstracts-retrieval-response.coredata.openaccessFlag`
- `abstracts-retrieval-response.coredata.prism:aggregationType`
- `abstracts-retrieval-response.coredata.prism:coverDate`
- `abstracts-retrieval-response.coredata.prism:doi`
- `abstracts-retrieval-response.coredata.prism:issn`
- `abstracts-retrieval-response.coredata.prism:issueIdentifier`
- `abstracts-retrieval-response.coredata.prism:publicationName`
- `abstracts-retrieval-response.coredata.prism:url`
- `abstracts-retrieval-response.coredata.prism:volume`
- `abstracts-retrieval-response.coredata.source-id`
- `abstracts-retrieval-response.coredata.srctype`
- `abstracts-retrieval-response.coredata.subtype`
- `abstracts-retrieval-response.coredata.subtypeDescription`

### Scopus Search (ORCID Query) (`STANDARD`)

- `search-results`
- `search-results.entry`
- `search-results.entry[].@_fa`
- `search-results.entry[].affiliation`
- `search-results.entry[].citedby-count`
- `search-results.entry[].dc:creator`
- `search-results.entry[].dc:identifier`
- `search-results.entry[].dc:title`
- `search-results.entry[].eid`
- `search-results.entry[].link`
- `search-results.entry[].openaccess`
- `search-results.entry[].openaccessFlag`
- `search-results.entry[].pii`
- `search-results.entry[].prism:aggregationType`
- `search-results.entry[].prism:coverDate`
- `search-results.entry[].prism:coverDisplayDate`
- `search-results.entry[].prism:doi`
- `search-results.entry[].prism:issn`
- `search-results.entry[].prism:issueIdentifier`
- `search-results.entry[].prism:pageRange`
- `search-results.entry[].prism:publicationName`
- `search-results.entry[].prism:url`
- `search-results.entry[].prism:volume`
- `search-results.entry[].source-id`
- `search-results.entry[].subtype`
- `search-results.entry[].subtypeDescription`
- `search-results.link`
- `search-results.link[].@_fa`
- `search-results.link[].@href`
- `search-results.link[].@ref`
- `search-results.link[].@type`
- `search-results.opensearch:Query`
- `search-results.opensearch:Query.@role`
- `search-results.opensearch:Query.@searchTerms`
- `search-results.opensearch:Query.@startPage`
- `search-results.opensearch:itemsPerPage`
- `search-results.opensearch:startIndex`
- `search-results.opensearch:totalResults`

### Scopus Search (FIRSTAUTH+AFFIL) (`STANDARD`)

- `search-results`
- `search-results.entry`
- `search-results.entry[].@_fa`
- `search-results.entry[].affiliation`
- `search-results.entry[].citedby-count`
- `search-results.entry[].dc:creator`
- `search-results.entry[].dc:identifier`
- `search-results.entry[].dc:title`
- `search-results.entry[].eid`
- `search-results.entry[].freetoread`
- `search-results.entry[].freetoreadLabel`
- `search-results.entry[].link`
- `search-results.entry[].openaccess`
- `search-results.entry[].openaccessFlag`
- `search-results.entry[].prism:aggregationType`
- `search-results.entry[].prism:coverDate`
- `search-results.entry[].prism:coverDisplayDate`
- `search-results.entry[].prism:doi`
- `search-results.entry[].prism:eIssn`
- `search-results.entry[].prism:issn`
- `search-results.entry[].prism:issueIdentifier`
- `search-results.entry[].prism:pageRange`
- `search-results.entry[].prism:publicationName`
- `search-results.entry[].prism:url`
- `search-results.entry[].prism:volume`
- `search-results.entry[].source-id`
- `search-results.entry[].subtype`
- `search-results.entry[].subtypeDescription`
- `search-results.link`
- `search-results.link[].@_fa`
- `search-results.link[].@href`
- `search-results.link[].@ref`
- `search-results.link[].@type`
- `search-results.opensearch:Query`
- `search-results.opensearch:Query.@role`
- `search-results.opensearch:Query.@searchTerms`
- `search-results.opensearch:Query.@startPage`
- `search-results.opensearch:itemsPerPage`
- `search-results.opensearch:startIndex`
- `search-results.opensearch:totalResults`

### Scopus Search (SUBJAREA Filter) (`STANDARD`)

- `search-results`
- `search-results.entry`
- `search-results.entry[].@_fa`
- `search-results.entry[].affiliation`
- `search-results.entry[].citedby-count`
- `search-results.entry[].dc:creator`
- `search-results.entry[].dc:identifier`
- `search-results.entry[].dc:title`
- `search-results.entry[].eid`
- `search-results.entry[].freetoread`
- `search-results.entry[].freetoreadLabel`
- `search-results.entry[].link`
- `search-results.entry[].openaccess`
- `search-results.entry[].openaccessFlag`
- `search-results.entry[].prism:aggregationType`
- `search-results.entry[].prism:coverDate`
- `search-results.entry[].prism:coverDisplayDate`
- `search-results.entry[].prism:doi`
- `search-results.entry[].prism:eIssn`
- `search-results.entry[].prism:issn`
- `search-results.entry[].prism:issueIdentifier`
- `search-results.entry[].prism:pageRange`
- `search-results.entry[].prism:publicationName`
- `search-results.entry[].prism:url`
- `search-results.entry[].prism:volume`
- `search-results.entry[].pubmed-id`
- `search-results.entry[].source-id`
- `search-results.entry[].subtype`
- `search-results.entry[].subtypeDescription`
- `search-results.link`
- `search-results.link[].@_fa`
- `search-results.link[].@href`
- `search-results.link[].@ref`
- `search-results.link[].@type`
- `search-results.opensearch:Query`
- `search-results.opensearch:Query.@role`
- `search-results.opensearch:Query.@searchTerms`
- `search-results.opensearch:Query.@startPage`
- `search-results.opensearch:itemsPerPage`
- `search-results.opensearch:startIndex`
- `search-results.opensearch:totalResults`

### Serial Title (ISSN Subject Areas) (`default`)

- `serial-metadata-response`
- `serial-metadata-response.entry`
- `serial-metadata-response.entry[].@_fa`
- `serial-metadata-response.entry[].SJRList`
- `serial-metadata-response.entry[].SNIPList`
- `serial-metadata-response.entry[].citeScoreYearInfoList`
- `serial-metadata-response.entry[].coverageEndYear`
- `serial-metadata-response.entry[].coverageStartYear`
- `serial-metadata-response.entry[].dc:publisher`
- `serial-metadata-response.entry[].dc:title`
- `serial-metadata-response.entry[].link`
- `serial-metadata-response.entry[].oaAllowsAuthorPaid`
- `serial-metadata-response.entry[].openArchiveArticle`
- `serial-metadata-response.entry[].openaccess`
- `serial-metadata-response.entry[].openaccessArticle`
- `serial-metadata-response.entry[].openaccessStartDate`
- `serial-metadata-response.entry[].openaccessType`
- `serial-metadata-response.entry[].prism:aggregationType`
- `serial-metadata-response.entry[].prism:eIssn`
- `serial-metadata-response.entry[].source-id`
- `serial-metadata-response.entry[].subject-area`
- `serial-metadata-response.link`
- `serial-metadata-response.link[].@_fa`
- `serial-metadata-response.link[].@href`
- `serial-metadata-response.link[].@ref`
- `serial-metadata-response.link[].@type`

## Errors & Restrictions Observed

- **Author Search (`STANDARD`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Author Search (`COMPLETE`)** → `400` (Invalid request or query (400 Bad Request)): `{"status": {"statusCode": "INVALID_INPUT", "statusText": "View parameter entered is not valid for this service"}}`
- **Author Retrieval (`LIGHT`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Author Retrieval (`STANDARD`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Author Retrieval (`ENHANCED`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Author Retrieval (`METRICS`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Scopus Search (`COMPLETE`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Affiliation Search (`STANDARD`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Affiliation Retrieval (`LIGHT`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Affiliation Retrieval (`STANDARD`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Affiliation Retrieval (`ENHANCED`)** → `400` (Invalid request or query (400 Bad Request)): `{"status": {"statusCode": "INVALID_INPUT", "statusText": "View parameter entered is not valid for this service"}}`
- **Abstract Retrieval (`META_ABS`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Abstract Retrieval (`FULL`)** → `401` (Authentication problem (401 Unauthorized)): `{"status": {"statusCode": "AUTHORIZATION_ERROR", "statusText": "The requestor is not authorized to access the requested view or fields of the resource"}}`
- **Citation Overview (`STANDARD`)** → `403` (Access or entitlement restriction (403 Forbidden)): `{"status": {"statusCode": "AUTHENTICATION_ERROR", "statusText": "Requestor configuration settings insufficient for access to this resource."}}`