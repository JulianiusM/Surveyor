/*
 * Copyright 2026 Julian Malovanij
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import type {DefaultItemAssignmentRelationEntity} from '../../../../../types/EntityTypes';
import {NumericProfileBase} from './NumericProfileBase';
import type {BaseEntity} from './BaseEntity';
import type {BaseEntityItem} from './BaseEntityItem';

/** Declares root and item references for tracked numeric Profile assignments. */
export abstract class DefaultNumericEntityItemAssignment<ItemId extends string | number = string>
    extends NumericProfileBase implements DefaultItemAssignmentRelationEntity<ItemId> {
    abstract entity: BaseEntity;
    abstract entityId: string;
    abstract item: BaseEntityItem;
    abstract itemId: ItemId;
}
